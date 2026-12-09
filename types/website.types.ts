import type { Tables, TablesInsert, TablesUpdate } from './database.types'

/**
 * Tipos del módulo Website sobre los tipos generados (`database.types.ts`).
 *
 * Las columnas salen siempre de `Tables<'website_…'>`. Aquí solo se estrechan
 * las que en la base son texto con un CHECK (estados, layouts, tipo de enlace)
 * y los JSON con forma conocida (`social_links`). Las filas leídas de Supabase
 * se normalizan con los `to…Row` de `app/utils/websiteRows.ts` (TRY-96).
 */

export type WebsiteSocialLink = { network: string; url: string }

export type WebsitePageStatus = 'draft' | 'published' | 'archived'
export type WebsitePageLayout = 'default' | 'full_width' | 'landing'
export type WebsiteHeaderLayout = 'classic' | 'centered' | 'minimal'
export type WebsiteFooterLayout = 'columns' | 'simple' | 'minimal'
export type WebsiteMenuLinkType =
  | 'home' | 'page' | 'post' | 'category' | 'blog' | 'gallery' | 'galleries' | 'storefront' | 'url'
export type WebsiteGalleryLayout = 'grid' | 'masonry' | 'carousel'
export type WebsitePostStatus = 'draft' | 'scheduled' | 'published' | 'archived'
export type WebsiteCommentStatus = 'pending' | 'approved' | 'spam' | 'rejected'
export type WebsiteRedirectStatusCode = 301 | 302
export type WebsiteSubmissionStatus = 'new' | 'read' | 'archived'

export type WebsiteSettingsRow = Omit<Tables<'website_settings'>, 'header_layout' | 'footer_layout' | 'social_links'> & {
  header_layout: WebsiteHeaderLayout
  footer_layout: WebsiteFooterLayout
  social_links: WebsiteSocialLink[]
}
export type WebsiteSettingsInsert = TablesInsert<'website_settings'>
export type WebsiteSettingsUpdate = TablesUpdate<'website_settings'>

export type WebsitePageRow = Omit<Tables<'website_page'>, 'status' | 'layout'> & {
  status: WebsitePageStatus
  layout: WebsitePageLayout
}
export type WebsitePageInsert = TablesInsert<'website_page'>
export type WebsitePageUpdate = TablesUpdate<'website_page'>
export type WebsitePageRevisionRow = Tables<'website_page_revision'>

export type WebsiteMenuRow = Tables<'website_menu'>
export type WebsiteMenuInsert = TablesInsert<'website_menu'>
export type WebsiteMenuUpdate = TablesUpdate<'website_menu'>

export type WebsiteMenuItemRow = Omit<Tables<'website_menu_item'>, 'link_type'> & { link_type: WebsiteMenuLinkType }
export type WebsiteMenuItemInsert = TablesInsert<'website_menu_item'>
export type WebsiteMenuItemUpdate = TablesUpdate<'website_menu_item'>

export type WebsiteMediaRow = Tables<'website_media'>
export type WebsiteMediaInsert = TablesInsert<'website_media'>
export type WebsiteMediaUpdate = TablesUpdate<'website_media'>

export type WebsiteGalleryRow = Omit<Tables<'website_gallery'>, 'layout' | 'status'> & {
  layout: WebsiteGalleryLayout
  status: WebsitePageStatus
}
export type WebsiteGalleryInsert = TablesInsert<'website_gallery'>
export type WebsiteGalleryUpdate = TablesUpdate<'website_gallery'>

export type WebsiteGalleryItemRow = Tables<'website_gallery_item'>
export type WebsiteGalleryItemInsert = TablesInsert<'website_gallery_item'>
export type WebsiteGalleryItemUpdate = TablesUpdate<'website_gallery_item'>

export type WebsiteAuthorRow = Omit<Tables<'website_author'>, 'social_links'> & { social_links: WebsiteSocialLink[] }
export type WebsiteAuthorInsert = TablesInsert<'website_author'>
export type WebsiteAuthorUpdate = TablesUpdate<'website_author'>

export type WebsiteCategoryRow = Tables<'website_category'>
export type WebsiteCategoryInsert = TablesInsert<'website_category'>
export type WebsiteCategoryUpdate = TablesUpdate<'website_category'>

export type WebsiteTagRow = Tables<'website_tag'>
export type WebsiteTagInsert = TablesInsert<'website_tag'>
export type WebsiteTagUpdate = TablesUpdate<'website_tag'>

export type WebsitePostRow = Omit<Tables<'website_post'>, 'status'> & { status: WebsitePostStatus }
export type WebsitePostInsert = TablesInsert<'website_post'>
export type WebsitePostUpdate = TablesUpdate<'website_post'>
export type WebsitePostTagRow = Tables<'website_post_tag'>
export type WebsitePostRevisionRow = Tables<'website_post_revision'>

export type WebsiteCommentRow = Omit<Tables<'website_comment'>, 'status'> & { status: WebsiteCommentStatus }
export type WebsiteCommentUpdate = TablesUpdate<'website_comment'>

export type WebsiteRedirectRow = Omit<Tables<'website_redirect'>, 'status_code'> & { status_code: WebsiteRedirectStatusCode }
export type WebsiteRedirectInsert = TablesInsert<'website_redirect'>
export type WebsiteRedirectUpdate = TablesUpdate<'website_redirect'>

export type WebsiteContactSubmissionRow = Omit<Tables<'website_contact_submission'>, 'status'> & {
  status: WebsiteSubmissionStatus
}
export type WebsiteContactSubmissionUpdate = TablesUpdate<'website_contact_submission'>
