-- US-47 CA3, CA6 y CA8: solo en Supabase local aislado; todos los datos se revierten.
BEGIN;
DO $tests$
DECLARE
    centro UUID;
    otro UUID;
    conversacion UUID := gen_random_uuid();
    aviso UUID;
    cantidad INTEGER;
BEGIN
    INSERT INTO public.centros (nombre, email, localidad, politica_privacidad_aceptada, politica_privacidad_aceptada_en)
    VALUES ('Centro US-47', 'us47-contador@example.invalid', 'Barcelona', TRUE, now()) RETURNING id INTO centro;
    INSERT INTO public.centros (nombre, email, localidad, politica_privacidad_aceptada, politica_privacidad_aceptada_en)
    VALUES ('Otro US-47', 'us47-otro@example.invalid', 'Barcelona', TRUE, now()) RETURNING id INTO otro;

    INSERT INTO public.avisos (centro_id, tipo, texto, enlace, referencia_id)
    VALUES (centro, 'mensaje_nuevo', 'Otro centro te ha escrito.', '/mensajes/' || conversacion, conversacion)
    RETURNING id, contador INTO aviso, cantidad;
    IF cantidad <> 1 THEN RAISE EXCEPTION 'contador inicial distinto de 1'; END IF;
    BEGIN
        UPDATE public.avisos SET contador = NULL WHERE id = aviso;
        RAISE EXCEPTION 'contador acepta NULL';
    EXCEPTION WHEN not_null_violation THEN NULL;
    END;
    BEGIN
        UPDATE public.avisos SET contador = 0 WHERE id = aviso;
        RAISE EXCEPTION 'contador acepta cero';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO public.avisos (centro_id, tipo, texto, enlace, referencia_id)
        VALUES (centro, 'mensaje_nuevo', 'Duplicado.', '/mensajes/' || conversacion, conversacion);
        RAISE EXCEPTION 'dos grupos no leidos para el mismo centro y conversacion';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    UPDATE public.avisos SET contador = 3, leido_en = now() WHERE id = aviso;
    INSERT INTO public.avisos (centro_id, tipo, texto, enlace, referencia_id)
    VALUES (centro, 'mensaje_nuevo', 'Un mensaje nuevo.', '/mensajes/' || conversacion, conversacion);
    IF (SELECT contador FROM public.avisos WHERE id = aviso) <> 3 THEN
        RAISE EXCEPTION 'se ha modificado el historial leido';
    END IF;
    IF (SELECT contador FROM public.avisos WHERE centro_id = centro AND referencia_id = conversacion AND leido_en IS NULL) <> 1 THEN
        RAISE EXCEPTION 'no se reinicia el contador tras leer';
    END IF;
    INSERT INTO public.avisos (centro_id, tipo, texto, enlace, referencia_id)
    VALUES (otro, 'mensaje_nuevo', 'Otro destinatario.', '/mensajes/' || conversacion, conversacion);
    -- Los avisos de pedidos no se agrupan ni entran en la unicidad de mensajes.
    INSERT INTO public.avisos (centro_id, tipo, texto, enlace, referencia_id)
    VALUES (centro, 'pedido_nuevo', 'Pedido 1.', '/pedidos/' || conversacion, conversacion),
           (centro, 'pedido_nuevo', 'Pedido 2.', '/pedidos/' || conversacion, conversacion);
    IF NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
                   WHERE c.relname = 'avisos_mensaje_no_leido_unico' AND i.indisunique AND i.indisvalid) THEN
        RAISE EXCEPTION 'falta el indice unico valido de agrupacion';
    END IF;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.avisos'::regclass) THEN
        RAISE EXCEPTION 'se ha perdido RLS';
    END IF;
END
$tests$;
ROLLBACK;
