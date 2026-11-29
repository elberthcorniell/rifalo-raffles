import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  aggregatePurchaseActivity,
  dashboardWindow,
  summarizeOrgs,
} from '../src/lib/superadmin-dashboard-math.ts'

const ORGS = [
  { id: 'org-a', name: 'Alpha', slug: 'alpha', createdAt: '2026-11-02T15:00:00-04:00' },
  { id: 'org-b', name: 'Beta', slug: 'beta', createdAt: '2026-10-20T12:00:00-04:00' },
]

describe('dashboardWindow', () => {
  it('covers 30 Santo Domingo days ending today', () => {
    const window = dashboardWindow(new Date('2026-11-12T18:00:00Z'))
    assert.equal(window.today, '2026-11-12')
    assert.equal(window.startDay, '2026-10-14')
    assert.equal(window.series.length, 30)
    assert.equal(window.series[0].day, '2026-10-14')
    assert.equal(window.series[29].day, '2026-11-12')
    assert.equal(window.monthStart.toISOString(), '2026-11-01T04:00:00.000Z')
    assert.equal(window.monthEnd.toISOString(), '2026-12-01T04:00:00.000Z')
  })

  it('keeps the last hour of the previous Santo Domingo day in that day', () => {
    const window = dashboardWindow(new Date('2026-11-01T03:30:00Z'))
    assert.equal(window.today, '2026-10-31')
    assert.equal(window.monthStart.toISOString(), '2026-10-01T04:00:00.000Z')
  })
})

describe('aggregatePurchaseActivity', () => {
  const window = dashboardWindow(new Date('2026-11-12T18:00:00Z'))

  it('buckets tickets by Santo Domingo day and month', () => {
    const activity = aggregatePurchaseActivity(
      [
        {
          orgId: 'org-a',
          quantity: 2,
          totalAmount: 100,
          status: 'confirmed',
          submittedAt: '2026-11-12T15:00:00-04:00',
        },
        {
          orgId: 'org-a',
          quantity: 4,
          totalAmount: 200,
          status: 'pending',
          submittedAt: '2026-11-11T23:30:00-04:00',
        },
        {
          orgId: 'org-b',
          quantity: 9,
          totalAmount: 90,
          status: 'rejected',
          submittedAt: '2026-11-10T12:00:00-04:00',
        },
        {
          orgId: 'org-b',
          quantity: 7,
          totalAmount: 70,
          status: 'confirmed',
          submittedAt: '2026-10-31T22:00:00-04:00',
        },
      ],
      ORGS,
      window
    )

    const nov12 = activity.series.find((point) => point.day === '2026-11-12')
    const nov11 = activity.series.find((point) => point.day === '2026-11-11')
    assert.equal(nov12?.confirmed, 2)
    assert.equal(nov12?.tickets, 2)
    assert.equal(nov11?.pending, 4)
    assert.equal(activity.confirmedMonth, 1)
    assert.equal(activity.pendingMonth, 1)
    assert.equal(activity.rejectedMonth, 1)
    assert.equal(activity.ticketsMonth, 6)
    assert.equal(activity.confirmedTicketsMonth, 2)
    assert.equal(activity.revenueMonth, 100)
    assert.equal(activity.topOrgs.length, 1)
    assert.equal(activity.topOrgs[0].slug, 'alpha')
    assert.equal(activity.topOrgs[0].tickets, 6)
    assert.equal(activity.topOrgs[0].pending, 1)
  })
})

describe('summarizeOrgs', () => {
  it('counts signups on the Santo Domingo day and inside the month', () => {
    const window = dashboardWindow(new Date('2026-11-12T18:00:00Z'))
    const summary = summarizeOrgs(
      [
        ...ORGS,
        {
          id: 'org-c',
          name: 'Gamma',
          slug: 'gamma',
          createdAt: '2026-11-01T03:30:00Z',
          customDomain: 'gamma.example',
          onboardingCompletedAt: null,
        },
      ],
      window,
      window.series
    )

    assert.equal(summary.orgsNewMonth, 1)
    assert.equal(summary.customDomains, 1)
    assert.equal(summary.orgsOnboardingOpen, 3)
    assert.equal(summary.series.find((point) => point.day === '2026-11-02')?.signups, 1)
    assert.equal(summary.series.find((point) => point.day === '2026-10-31')?.signups, 1)
    assert.equal(summary.series.find((point) => point.day === '2026-10-20')?.signups, 1)
  })
})
