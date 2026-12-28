-- ════════════════════════════════════════════════════════════════════════════
-- Términos y condiciones predeterminados por empresa (TRY-129)
-- ════════════════════════════════════════════════════════════════════════════
-- `order.terms` existe desde la primera migración de órdenes y se muestra en la
-- orden impresa y en la cotización en línea (/q/[token]), pero había que
-- escribirlo en cada orden. Ahora cada empresa guarda un texto para ventas y
-- otro para compras en `sales_settings`, y el formulario «Nueva orden» del panel
-- lo precarga según el tipo de orden.
--
-- Sin políticas nuevas: `sales_settings` ya la lee todo el equipo y solo
-- owner/admin la crean o cambian (RLS de 20261206120000_credit_limit_block).
-- Las órdenes existentes, el POS, la tienda y las cotizaciones no cambian: la
-- precarga ocurre solo en el cliente, al crear una orden desde el panel.

ALTER TABLE public.sales_settings
    ADD COLUMN IF NOT EXISTS default_sale_terms     TEXT,
    ADD COLUMN IF NOT EXISTS default_purchase_terms TEXT;

-- Límite generoso para evitar textos accidentales enormes (p. ej. un pegado
-- de un PDF completo). Un contrato largo cabe holgado en 20 000 caracteres.
ALTER TABLE public.sales_settings
    DROP CONSTRAINT IF EXISTS sales_settings_default_terms_length;
ALTER TABLE public.sales_settings
    ADD CONSTRAINT sales_settings_default_terms_length CHECK (
        char_length(coalesce(default_sale_terms, '')) <= 20000
        AND char_length(coalesce(default_purchase_terms, '')) <= 20000
    );

COMMENT ON COLUMN public.sales_settings.default_sale_terms IS
    'Términos y condiciones que se precargan en las nuevas órdenes de venta del panel (TRY-129).';
COMMENT ON COLUMN public.sales_settings.default_purchase_terms IS
    'Términos y condiciones que se precargan en las nuevas órdenes de compra del panel (TRY-129).';
