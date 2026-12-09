/**
 * Normalización de las filas del módulo Website leídas de Supabase (TRY-96).
 *
 * Estados, layouts y tipo de enlace son texto con un CHECK en la base, y los
 * tipos generados los exponen como `string`. `social_links` es `jsonb`. Aquí se
 * validan al leer para que formularios y listados trabajen con tipos conocidos.
 *
 * Si la base devolviera un valor desconocido (una migración nueva antes de
 * actualizar el cliente), se usa el valor más conservador: borrador, pendiente,
 * diseño por defecto. Así nada se publica ni se aprueba por un valor que el
 * cliente no entiende.
 */

import type { Json, Tables } from '../../types/database.types'
import type {
  WebsiteAuthorRow,
  WebsiteCommentRow,
  WebsiteCommentStatus,
  WebsiteContactSubmissionRow,
  WebsiteFooterLayout,
  WebsiteGalleryLayout,
  WebsiteGalleryRow,
  WebsiteHeaderLayout,
  WebsiteMenuItemRow,
  WebsiteMenuLinkType,
  WebsitePageLayout,
  WebsitePageRow,
  WebsitePageStatus,
  WebsitePostRow,
  WebsitePostStatus,
  WebsiteRedirectRow,
  WebsiteRedirectStatusCode,
  WebsiteSettingsRow,
  WebsiteSocialLink,
  WebsiteSubmissionStatus
} from '../../types/website.types'

const PAGE_STATUSES: WebsitePageStatus[] = ['draft', 'published', 'archived']
const PAGE_LAYOUTS: WebsitePageLayout[] = ['default', 'full_width', 'landing']
const HEADER_LAYOUTS: WebsiteHeaderLayout[] = ['classic', 'centered', 'minimal']
const FOOTER_LAYOUTS: WebsiteFooterLayout[] = ['columns', 'simple', 'minimal']
const MENU_LINK_TYPES: WebsiteMenuLinkType[] = [
  'home', 'page', 'post', 'category', 'blog', 'gallery', 'galleries', 'storefront', 'url'
]
const GALLERY_LAYOUTS: WebsiteGalleryLayout[] = ['grid', 'masonry', 'carousel']
const POST_STATUSES: WebsitePostStatus[] = ['draft', 'scheduled', 'published', 'archived']
const COMMENT_STATUSES: WebsiteCommentStatus[] = ['pending', 'approved', 'spam', 'rejected']
const REDIRECT_STATUS_CODES: WebsiteRedirectStatusCode[] = [301, 302]
const SUBMISSION_STATUSES: WebsiteSubmissionStatus[] = ['new', 'read', 'archived']

/** Devuelve `value` si está en `allowed`; si no, `fallback`. */
const pick = <T extends string | number>(allowed: readonly T[], value: unknown, fallback: T): T =>
  allowed.includes(value as T) ? value as T : fallback

/** Lee `social_links` (`jsonb`): conserva solo entradas `{ network, url }` de texto. */
export const parseWebsiteSocialLinks = (value: Json | null | undefined): WebsiteSocialLink[] => {
  if (!Array.isArray(value)) return []
  const links: WebsiteSocialLink[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const { network, url } = item
    if (typeof network === 'string' && typeof url === 'string') links.push({ network, url })
  }
  return links
}

export const toWebsiteSettingsRow = (row: Tables<'website_settings'>): WebsiteSettingsRow => ({
  ...row,
  header_layout: pick(HEADER_LAYOUTS, row.header_layout, 'classic'),
  footer_layout: pick(FOOTER_LAYOUTS, row.footer_layout, 'columns'),
  social_links: parseWebsiteSocialLinks(row.social_links)
})

export const toWebsitePageRow = (row: Tables<'website_page'>): WebsitePageRow => ({
  ...row,
  status: pick(PAGE_STATUSES, row.status, 'draft'),
  layout: pick(PAGE_LAYOUTS, row.layout, 'default')
})

export const toWebsiteMenuItemRow = (row: Tables<'website_menu_item'>): WebsiteMenuItemRow => ({
  ...row,
  link_type: pick(MENU_LINK_TYPES, row.link_type, 'url')
})

export const toWebsiteGalleryRow = (row: Tables<'website_gallery'>): WebsiteGalleryRow => ({
  ...row,
  layout: pick(GALLERY_LAYOUTS, row.layout, 'grid'),
  status: pick(PAGE_STATUSES, row.status, 'draft')
})

export const toWebsiteAuthorRow = (row: Tables<'website_author'>): WebsiteAuthorRow => ({
  ...row,
  social_links: parseWebsiteSocialLinks(row.social_links)
})

export const toWebsitePostRow = (row: Tables<'website_post'>): WebsitePostRow => ({
  ...row,
  status: pick(POST_STATUSES, row.status, 'draft')
})

export const toWebsiteCommentRow = (row: Tables<'website_comment'>): WebsiteCommentRow => ({
  ...row,
  status: pick(COMMENT_STATUSES, row.status, 'pending')
})

export const toWebsiteRedirectRow = (row: Tables<'website_redirect'>): WebsiteRedirectRow => ({
  ...row,
  status_code: pick(REDIRECT_STATUS_CODES, row.status_code, 301)
})

export const toWebsiteContactSubmissionRow = (
  row: Tables<'website_contact_submission'>
): WebsiteContactSubmissionRow => ({
  ...row,
  status: pick(SUBMISSION_STATUSES, row.status, 'new')
})
