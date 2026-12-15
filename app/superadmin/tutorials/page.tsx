'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useToast } from '@/hooks/use-toast'
import { createClient, hasSupabaseBrowserConfig } from '@/lib/supabase/client'
import { TUTORIAL_BUCKET, TUTORIAL_MAX_BYTES, tutorialFileError } from '@/lib/tutorial-videos'

type TutorialVideo = {
  name: string
  path: string
  publicUrl: string
  createdAt: string | null
  size: number | null
}

function formatBytes(size: number | null) {
  if (size == null) return ''
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`
  const mb = size / (1024 * 1024)
  return `${mb >= 10 ? mb.toFixed(0) : mb.toFixed(1)} MB`
}

function formatWhen(value: string | null) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('es-DO', { dateStyle: 'medium', timeStyle: 'short' })
}

export default function SuperadminTutorialsPage() {
  const { toast } = useToast()
  const [videos, setVideos] = useState<TutorialVideo[]>([])
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fileInputKey, setFileInputKey] = useState(0)
  const [uploadError, setUploadError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [latestUrl, setLatestUrl] = useState('')
  const [copied, setCopied] = useState('')

  const load = useCallback(async () => {
    setListError('')
    try {
      const response = await fetch('/api/platform/superadmin/tutorials')
      const json = await response.json()
      if (!response.ok || !json.success) {
        setListError(json.error || 'No se pudieron cargar los videos')
        return
      }
      setVideos(json.data)
    } catch {
      setListError('No se pudieron cargar los videos')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(url)
      toast({ title: 'Enlace copiado' })
    } catch {
      toast({ title: 'No se pudo copiar', variant: 'destructive' })
    }
  }

  function chooseFile(next: File | null) {
    setFile(next)
    setUploadError('')
  }

  const fileError = file ? tutorialFileError(file) || '' : ''

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!file || uploading || fileError) return
    if (!hasSupabaseBrowserConfig()) {
      setUploadError('No se pudo subir el video')
      return
    }

    setUploading(true)
    setUploadError('')
    try {
      const response = await fetch('/api/platform/superadmin/tutorials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          size: file.size,
          contentType: file.type,
        }),
      })
      const json = await response.json()
      if (!response.ok || !json.success) {
        setUploadError(json.error || 'No se pudo preparar la subida')
        return
      }

      const uploadFile =
        file.type === 'video/mp4' ? file : new File([file], file.name, { type: 'video/mp4' })
      const { path, token, publicUrl } = json.data as {
        path: string
        token: string
        publicUrl: string
      }
      const { error } = await createClient()
        .storage.from(TUTORIAL_BUCKET)
        .uploadToSignedUrl(path, token, uploadFile)
      if (error) {
        setUploadError(error.message || 'No se pudo subir el video')
        return
      }

      setLatestUrl(publicUrl)
      setCopied('')
      setFile(null)
      setFileInputKey((key) => key + 1)
      await load()
    } catch {
      setUploadError('No se pudo subir el video')
    } finally {
      setUploading(false)
    }
  }

  const limitMb = TUTORIAL_MAX_BYTES / (1024 * 1024)

  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-[#0B2447]">Videos de tutorial</h1>
        <p className="mt-1 text-muted-foreground">
          Sube un MP4 y copia el enlace público para pegarlo en un post del blog.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg text-[#0B2447]">Subir video</CardTitle>
          <CardDescription>Hasta {limitMb} MB. El enlace queda público.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="tutorial-video">Archivo MP4</Label>
              <Input
                key={fileInputKey}
                id="tutorial-video"
                type="file"
                accept="video/mp4,.mp4"
                disabled={uploading}
                onChange={(event) => chooseFile(event.target.files?.[0] || null)}
              />
              {file && (
                <p className="text-sm text-muted-foreground">
                  {file.name}
                  {file.size > 0 ? ` · ${formatBytes(file.size)}` : ''}
                </p>
              )}
            </div>

            {(fileError || uploadError) && (
              <p className="text-sm text-destructive">{fileError || uploadError}</p>
            )}

            <Button type="submit" disabled={!file || !!fileError || uploading}>
              {uploading && <Loader2 className="animate-spin" />}
              {uploading ? 'Subiendo...' : 'Subir video'}
            </Button>
          </form>

          {latestUrl && (
            <div className="mt-6 space-y-2 border-t pt-6">
              <p className="text-sm font-medium text-[#0B2447]">Enlace público</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  readOnly
                  value={latestUrl}
                  className="min-w-0 font-mono text-sm"
                  onFocus={(event) => event.currentTarget.select()}
                />
                <Button type="button" variant="outline" className="shrink-0" onClick={() => copy(latestUrl)}>
                  {copied === latestUrl ? <Check /> : <Copy />}
                  Copiar
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Este enlace es público.</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg text-[#0B2447]">Videos anteriores</CardTitle>
          <CardDescription>Los enlaces de los MP4 ya guardados.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading && <p className="text-sm text-muted-foreground">Cargando...</p>}
          {listError && <p className="text-sm text-destructive">{listError}</p>}
          {!loading && !listError && videos.length === 0 && (
            <p className="text-sm text-muted-foreground">Todavía no hay videos.</p>
          )}
          {videos.length > 0 && (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Archivo</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Enlace</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {videos.map((video) => (
                    <TableRow key={video.path}>
                      <TableCell>
                        <p className="max-w-[14rem] truncate font-medium text-[#0B2447]">{video.name}</p>
                        {video.size != null && (
                          <p className="text-xs text-muted-foreground">{formatBytes(video.size)}</p>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {formatWhen(video.createdAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <a
                            href={video.publicUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="max-w-[16rem] truncate text-sm text-[#1976D2] hover:underline sm:max-w-xs"
                          >
                            {video.publicUrl}
                          </a>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => copy(video.publicUrl)}
                          >
                            {copied === video.publicUrl ? <Check /> : <Copy />}
                            Copiar
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
