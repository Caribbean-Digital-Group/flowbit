import { describe, expect, it } from 'vitest'
import type { Tables } from '../../types/database.types'
import {
  parseWebsiteSocialLinks,
  toWebsiteAuthorRow,
  toWebsiteCommentRow,
  toWebsiteContactSubmissionRow,
  toWebsiteGalleryRow,
  toWebsiteMenuItemRow,
  toWebsitePageRow,
  toWebsitePostRow,
  toWebsiteRedirectRow,
  toWebsiteSettingsRow
} from '../../app/utils/websiteRows'

type WebsiteTable =
  | 'website_settings' | 'website_page' | 'website_menu_item' | 'website_gallery' | 'website_author'
  | 'website_post' | 'website_comment' | 'website_redirect' | 'website_contact_submission'

/** Las pruebas solo llenan las columnas que se normalizan; el resto se copia tal cual. */
const row = <T extends WebsiteTable>(_table: T, values: Partial<Tables<T>>): Tables<T> =>
  ({ id: 'r1', company_id: 'co1', ...values }) as Tables<T>

describe('parseWebsiteSocialLinks', () => {
  it('conserva las entradas { network, url } válidas', () => {
    expect(parseWebsiteSocialLinks([
      { network: 'instagram', url: 'https://instagram.com/x' },
      { network: 'x' },
      'texto',
      null,
      [1, 2],
      { network: 'facebook', url: 'https://facebook.com/x', extra: true }
    ])).toEqual([
      { network: 'instagram', url: 'https://instagram.com/x' },
      { network: 'facebook', url: 'https://facebook.com/x' }
    ])
  })

  it('devuelve una lista vacía si no es un arreglo', () => {
    expect(parseWebsiteSocialLinks(null)).toEqual([])
    expect(parseWebsiteSocialLinks({ network: 'x', url: 'y' })).toEqual([])
    expect(parseWebsiteSocialLinks('[]')).toEqual([])
  })
})

describe('normalizadores de filas', () => {
  it('conservan los valores conocidos y el resto de columnas', () => {
    const page = toWebsitePageRow(row('website_page', { status: 'published', layout: 'landing', title: 'Inicio' }))
    expect(page).toMatchObject({ id: 'r1', title: 'Inicio', status: 'published', layout: 'landing' })

    expect(toWebsitePostRow(row('website_post', { status: 'scheduled' })).status).toBe('scheduled')
    expect(toWebsiteCommentRow(row('website_comment', { status: 'spam' })).status).toBe('spam')
    expect(toWebsiteRedirectRow(row('website_redirect', { status_code: 302 })).status_code).toBe(302)
    expect(toWebsiteContactSubmissionRow(row('website_contact_submission', { status: 'read' })).status).toBe('read')
    expect(toWebsiteMenuItemRow(row('website_menu_item', { link_type: 'galleries' })).link_type).toBe('galleries')
    expect(toWebsiteGalleryRow(row('website_gallery', { layout: 'masonry', status: 'archived' })))
      .toMatchObject({ layout: 'masonry', status: 'archived' })
  })

  it('usan el valor conservador ante un valor desconocido', () => {
    expect(toWebsitePageRow(row('website_page', { status: 'live', layout: 'wide' })))
      .toMatchObject({ status: 'draft', layout: 'default' })
    expect(toWebsitePostRow(row('website_post', { status: 'live' })).status).toBe('draft')
    expect(toWebsiteCommentRow(row('website_comment', { status: 'ok' })).status).toBe('pending')
    expect(toWebsiteRedirectRow(row('website_redirect', { status_code: 307 })).status_code).toBe(301)
    expect(toWebsiteContactSubmissionRow(row('website_contact_submission', { status: 'x' })).status).toBe('new')
    expect(toWebsiteMenuItemRow(row('website_menu_item', { link_type: 'x' })).link_type).toBe('url')
    expect(toWebsiteGalleryRow(row('website_gallery', { layout: 'x', status: 'x' })))
      .toMatchObject({ layout: 'grid', status: 'draft' })
  })

  it('normalizan layouts y redes sociales de la configuración y los autores', () => {
    const settings = toWebsiteSettingsRow(row('website_settings', {
      header_layout: 'centered',
      footer_layout: 'otro',
      social_links: [{ network: 'x', url: 'https://x.com/a' }, 5]
    }))
    expect(settings).toMatchObject({
      header_layout: 'centered',
      footer_layout: 'columns',
      social_links: [{ network: 'x', url: 'https://x.com/a' }]
    })

    const author = toWebsiteAuthorRow(row('website_author', { display_name: 'Ana', social_links: {} }))
    expect(author).toMatchObject({ display_name: 'Ana', social_links: [] })
  })
})
