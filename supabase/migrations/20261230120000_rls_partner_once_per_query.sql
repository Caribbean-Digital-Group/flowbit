-- TRY-150 · RLS: contactos y relaciones resuelven la empresa una vez por consulta (grupo 2, sigue a TRY-148).
--
-- `partner` no tiene company_id: su política llamaba a partner_shares_company_with_user(id) en cada fila, y esa
-- función a user_belongs_to_company por cada relación. Ahora busca la relación con un EXISTS que PostgreSQL
-- resuelve en bloque, contra la lista de empresas que se calcula una sola vez.
-- El EXISTS lee rel_partner_company con su propio RLS, que ya muestra todas las relaciones de esas empresas.
-- Sus políticas solo llaman funciones SECURITY DEFINER, así que no hay recursión.
-- El acceso es el mismo. Ver docs/security-definer.md.

-- is_company_member y user_belongs_to_company tienen la misma condición, y my_company_ids() usa la segunda.
ALTER POLICY "Users can view their company relationships" ON public.rel_partner_company
    USING (
        company_id = ANY (ARRAY(SELECT public.my_company_ids()))
        OR public.is_own_partner(partner_id)
    );

-- Sin WITH CHECK, el alta también usaba el USING. Se escribe para que siga con el helper.
ALTER POLICY "Admins can manage relationships" ON public.rel_partner_company
    USING (company_id = ANY (ARRAY(SELECT public.my_admin_company_ids())))
    WITH CHECK (public.is_company_admin(company_id));

ALTER POLICY "Users can view partners of their companies" ON public.partner
    USING (EXISTS (
        SELECT 1 FROM public.rel_partner_company r
        WHERE r.partner_id = partner.id
          AND r.company_id = ANY (ARRAY(SELECT public.my_company_ids()))
    ));
