# Confirmación de correo en el registro

El registro de `/signup` ya puede esperar a que la persona confirme su correo. Hoy en producción **Confirm email está apagado**: Supabase crea la sesión al instante y el asistente sigue igual.

No prendas **Confirm email** hasta completar los pasos de abajo, en este orden. Si lo prendes antes, la gente crea la cuenta y se queda sin correo, o el enlace no vuelve a Rifalo.

Este archivo no cambia el proyecto de Supabase. Los pasos los haces tú en el dashboard. No uses `supabase config push`: `supabase/config.toml` es solo local.

## 1. SMTP de Resend

Authentication → **Emails** → **SMTP Settings**. Activa **Enable Custom SMTP**.

| Campo | Valor |
| --- | --- |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | la API key de Resend (la misma de envío; no la pegues en git) |
| Sender email | `hola@rifalo.do` |
| Sender name | `Rifalo` |

El remitente tiene que quedar `Rifalo <hola@rifalo.do>`. El puerto 465 es SSL. El dominio `rifalo.do` ya tiene que estar verificado en Resend; si no, el envío falla. Guarda y manda un correo de prueba a tu buzón antes de seguir.

## 2. Site URL y redirects

Authentication → **URL Configuration**.

- **Site URL:** `https://rifalo.do`
- **Redirect URLs**, una por línea:

```
https://rifalo.do/**
https://www.rifalo.do/**
```

La app manda estos destinos:

- `https://rifalo.do/auth/confirm?next=/signup` al crear la cuenta
- `https://rifalo.do/auth/confirm?next=/auth/reset-password` en la invitación de equipo

El comodín `/**` cubre la ruta y el query. Sin esto Supabase rechaza el `emailRedirectTo` y el enlace no abre Rifalo.

## 3. Plantillas

Authentication → **Emails** → **Templates**. En cada una, el botón tiene que usar `token_hash`, no `{{ .ConfirmationURL }}`. El `type` cambia según la plantilla.

**Confirm signup**

```html
<h2>Confirma tu correo</h2>
<p>Para seguir con tu rifa en Rifalo, confirma este correo.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/signup">Confirmar correo</a></p>
```

**Invite user**

```html
<h2>Te invitaron a Rifalo</h2>
<p>Acepta la invitación y elige tu contraseña.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/auth/reset-password">Aceptar invitación</a></p>
```

**Reset password**

```html
<h2>Restablece tu contraseña</h2>
<p>Elige una contraseña nueva para tu cuenta de Rifalo.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/auth/reset-password">Elegir contraseña</a></p>
```

`{{ .SiteURL }}` sale de la Site URL del paso 2 (`https://rifalo.do`). No cambies `type`: `email` confirma el registro, `invite` la invitación y `recovery` el restablecimiento.

## 4. Límite de correos

Authentication → **Rate Limits**. Sube **Rate limit for sending emails**.

Con el SMTP de Supabase el tope es 2 correos por hora y el registro se traba en cuanto hay más de un intento. Con Resend puedes subirlo. Deja al menos **30** por hora. Si esperas un pico, súbelo más.

## 5. Recién ahí, Confirm email

Authentication → **Providers** (o **Sign In / Providers**) → **Email** → activa **Confirm email**.

Hasta este momento el registro sigue entrando directo, sin correo de confirmación. El orden del asistente no cambia: rifa, organización, marca, cobros y, al final, la cuenta.

Cuando el interruptor esté encendido:

1. La persona llena la rifa, la organización, la marca y los cobros.
2. En el último paso crea la cuenta. `signUp` manda el enlace a `/auth/confirm?next=/signup`.
3. Si Supabase devuelve sesión (confirmación apagada), se publica enseguida, como hoy.
4. Si no hay sesión, el navegador guarda el borrador en IndexedDB, imágenes incluidas, y muestra **Revisa tu correo**. Ahí puede reenviar el enlace o pulsar **Ya confirmé, iniciar sesión**. La contraseña no se guarda.
5. Al abrir el enlace, `/auth/confirm` crea la sesión, vuelve a `/signup` y publica ese borrador. Si cierra la pestaña antes de confirmar, el borrador sigue en ese navegador.

La invitación de equipo y el restablecimiento usan la misma ruta `/auth/confirm`. Los enlaces viejos que llegan con el token en el hash (`#access_token`… y `type=recovery` o `type=invite`) siguen abriendo `/auth/reset-password`. No los rompas al editar las plantillas: solo cambia el `href`.

## Probar

No hay preview útil en Vercel: el deployment de Preview no tiene las variables de Supabase y está detrás de SSO. Prueba en local, o en producción con tu propio buzón después del deploy.

### Local, con Supabase y Inbucket

1. En `supabase/config.toml` (solo en tu máquina, no lo subas) deja `site_url = "http://127.0.0.1:3000"` y pon:

```toml
additional_redirect_urls = ["http://127.0.0.1:3000/**", "http://localhost:3000/**"]
```

En `[auth.email]`:

```toml
enable_confirmations = true
```

2. `supabase start`. En `supabase status` copia la URL de la API y la anon key a `.env.local` (`NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
3. `npm run dev` y abre el mismo host que la Site URL local, `http://127.0.0.1:3000/signup`.
4. Llena la rifa hasta el final y crea la cuenta con un correo cualquiera. Tienes que ver **Revisa tu correo**. Inbucket (la URL sale en `supabase status`, casi siempre `http://127.0.0.1:54324`) tiene el mensaje.
5. Abre el enlace. Con la plantilla local por defecto pasa por GoTrue y vuelve a `/auth/confirm?next=/signup&code=…`. Al regresar, la rifa se publica con el título, los cobros y las imágenes que guardaste. No tienes que llenar el asistente otra vez.
6. Si no llega el correo, revisa que `enable_confirmations` esté en `true` y que el redirect esté en la lista. Si el enlace dice que no es válido, pide otro con **Reenviar correo**.

Para probar el `token_hash` de las plantillas de arriba hace falta pegar ese HTML en la plantilla local. En producción, con las plantillas del dashboard, el enlace trae `token_hash` y no depende del navegador donde empezó el registro.

### Producción, con tu buzón

Hazlo después del deploy, con los cinco pasos del dashboard ya guardados, y solo con un correo tuyo.

1. Entra a `https://rifalo.do/signup`, arma la rifa y en el último paso regístrate con tu correo.
2. Abre el mensaje de `Rifalo <hola@rifalo.do>`. El enlace tiene que ser `https://rifalo.do/auth/confirm?token_hash=…&type=email&next=/signup`.
3. Al abrirlo vuelves a `/signup` y la rifa queda publicada con lo que habías llenado, imágenes incluidas.
4. Invita a tu mismo correo desde el equipo de una organización en plan Ilimitado, o dispara un restablecimiento. El enlace usa `type=invite` o `type=recovery` y `next=/auth/reset-password`, y termina en la pantalla de contraseña nueva.

Si algo falla, el navegador vuelve a `/signup` con el aviso «No se pudo confirmar el enlace. Pide uno nuevo.» No dejes **Confirm email** encendido si el SMTP o las plantillas no están listos: apágalo y el registro vuelve a entrar directo.
