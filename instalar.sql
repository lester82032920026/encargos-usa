create table public.productos (
 sku text primary key, grupo text not null, nombre text not null default '',
 detalles text not null default '', imagen text not null, precio bigint check (precio between 0 and 100000000)
);
insert into public.productos (sku,grupo,imagen)
select codigo,grupo,'img/'||codigo||'.webp'
from (select prefijo||'-'||lpad(n::text,3,'0') codigo, grupo
 from (values ('EST','estacion',38),('BAT','bateria',20),('INV','inversor',15),('ACC','acc',21),('FRI','frio',23),('CLI','clima',17),('MOT','moto',18),('EBI','ebike',16),('HOG','hogar',17),('AUD','audio',5),('HER','herr',9)) as g(prefijo,grupo,cantidad)
 cross join lateral generate_series(1,cantidad) n) s;
create table public.gestores (
 codigo text primary key check(codigo ~ '^[A-Za-z0-9_-]{1,40}$'), usuario uuid unique references auth.users(id) on delete set null,
 nombre text not null, telefono text not null check(telefono ~ '^[1-9][0-9]{7,14}$'),
 porcentaje numeric(5,2) not null check(porcentaje between 0 and 100), cesion numeric(5,2) not null default 30 check(cesion between 0 and 100)
);
insert into public.gestores(codigo,nombre,telefono,porcentaje) values
 ('principal','Gestora principal','5355290569',10),('gestor2','Gestor 2','5353215465',8);
create table public.clientes(telefono text primary key, nombre text not null, provincia text not null, municipio text not null, actualizado timestamptz not null default now());
create table public.pedidos(
 id uuid primary key, creado timestamptz not null default now(), gestor text not null references public.gestores(codigo),
 telefono text not null references public.clientes(telefono), nombre text not null, provincia text not null, municipio text not null,
 nota text not null, articulos jsonb not null, estado text not null default 'Recibido' check(estado in ('Recibido','Cotizado','Completado')),
 base bigint not null default 0, envio bigint not null default 0, gestion bigint not null default 0,
 neto bigint not null default 0, adicional bigint not null default 0
);
create index pedidos_gestor_fecha on public.pedidos(gestor,creado desc);
create index pedidos_cliente on public.pedidos(telefono);
alter table public.productos enable row level security;
alter table public.gestores enable row level security;
alter table public.clientes enable row level security;
alter table public.pedidos enable row level security;
revoke all on public.productos,public.gestores,public.clientes,public.pedidos from anon,authenticated;
create function public.mi_gestor() returns text language sql stable security definer set search_path='' as $$
 select codigo from public.gestores where usuario=auth.uid()
$$;
revoke all on function public.mi_gestor() from public;
grant execute on function public.mi_gestor() to authenticated;
grant select on public.productos to anon, authenticated;
grant update on public.productos to authenticated;
grant select on public.gestores,public.pedidos,public.clientes to authenticated;
grant update(porcentaje,cesion) on public.gestores to authenticated;
create policy catalogo on public.productos for select using(true);
create policy editar on public.productos for update to authenticated using((select public.mi_gestor())='principal') with check((select public.mi_gestor())='principal');
create policy equipo on public.gestores for select to authenticated using((select public.mi_gestor()) in ('principal',codigo));
create policy porcentajes on public.gestores for update to authenticated using((select public.mi_gestor())='principal') with check((select public.mi_gestor())='principal');
create policy bandeja on public.pedidos for select to authenticated using((select public.mi_gestor()) in ('principal',gestor));
create policy contactos on public.clientes for select to authenticated using((select public.mi_gestor())='principal');

create function public.registrar(p_id uuid,p_ref text,p_tel text,p_nombre text,p_prov text,p_muni text,p_nota text,p_carrito jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare destino public.gestores; lista jsonb; cantidad int; previo public.pedidos;
begin
 if p_id is null or coalesce(p_tel,'') !~ '^[1-9][0-9]{7,14}$' or coalesce(length(trim(p_nombre)),0) not between 3 and 100 or coalesce(length(trim(p_prov)),0) not between 2 and 80 or coalesce(length(trim(p_muni)),0) not between 2 and 80 or length(coalesce(p_nota,''))>500 then raise exception 'Revisa los datos de contacto'; end if;
 if jsonb_typeof(p_carrito) is distinct from 'array' then raise exception 'Carrito no válido'; end if;
 if jsonb_array_length(p_carrito) not between 1 and 199 then raise exception 'Carrito vacío o no válido'; end if;
 select jsonb_agg(jsonb_build_object('sku',p.sku,'nombre',p.nombre,'cantidad',i.cantidad,'precio',p.precio) order by p.sku), count(distinct p.sku) into lista,cantidad
 from jsonb_to_recordset(p_carrito) i(sku text,cantidad int) join public.productos p on p.sku=i.sku where i.cantidad between 1 and 99;
 if cantidad <> jsonb_array_length(p_carrito) then raise exception 'Hay artículos o cantidades no válidos'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into previo from public.pedidos where id=p_id;
 if found then
  if previo.telefono<>p_tel or previo.articulos<>lista or previo.nombre<>trim(p_nombre) or previo.provincia<>trim(p_prov) or previo.municipio<>trim(p_muni) or previo.nota<>coalesce(p_nota,'') then raise exception 'Identificador ya utilizado'; end if;
  select * into destino from public.gestores where codigo=previo.gestor;
 else
  select * into destino from public.gestores where codigo='principal' or (codigo=p_ref and usuario is not null) order by (codigo=p_ref) desc nulls last limit 1;
  insert into public.clientes(telefono,nombre,provincia,municipio) values(p_tel,trim(p_nombre),trim(p_prov),trim(p_muni)) on conflict(telefono) do update set nombre=excluded.nombre,provincia=excluded.provincia,municipio=excluded.municipio,actualizado=now();
  insert into public.pedidos(id,gestor,telefono,nombre,provincia,municipio,nota,articulos) values(p_id,destino.codigo,p_tel,trim(p_nombre),trim(p_prov),trim(p_muni),coalesce(p_nota,''),lista);
 end if;
 return jsonb_build_object('id',p_id,'telefono',destino.telefono,'nombre',destino.nombre);
end $$;
revoke all on function public.registrar(uuid,text,text,text,text,text,text,jsonb) from public;
grant execute on function public.registrar(uuid,text,text,text,text,text,text,jsonb) to anon,authenticated;

create function public.cotizar(p_id uuid,p_base bigint,p_envio bigint,p_gestion bigint,p_cerrar boolean) returns public.pedidos language plpgsql security definer set search_path='' as $$
declare orden public.pedidos; responsable public.gestores; bruto bigint; cesion bigint;
begin
 select * into orden from public.pedidos where id=p_id for update;
 if not found or coalesce(public.mi_gestor(),'') not in ('principal',orden.gestor) then raise exception 'Pedido no disponible'; end if;
 if orden.estado='Completado' then raise exception 'El pedido ya fue completado'; end if;
 if p_base is null or p_envio is null or p_gestion is null or least(p_base,p_envio,p_gestion)<0 or greatest(p_base,p_envio,p_gestion)>1000000000 or p_base+p_envio+p_gestion<=0 then raise exception 'Revisa los importes'; end if;
 select * into responsable from public.gestores where codigo=orden.gestor;
 bruto:=round((p_base+p_envio+p_gestion)*responsable.porcentaje/100);
 cesion:=case when responsable.codigo='principal' then 0 else round(bruto*responsable.cesion/100) end;
 update public.pedidos set base=p_base,envio=p_envio,gestion=p_gestion,estado=case when p_cerrar then 'Completado' else 'Cotizado' end,
 neto=case when p_cerrar then bruto-cesion else 0 end,adicional=case when p_cerrar then cesion else 0 end where id=p_id returning * into orden;
 return orden;
end $$;
revoke all on function public.cotizar(uuid,bigint,bigint,bigint,boolean) from public;
grant execute on function public.cotizar(uuid,bigint,bigint,bigint,boolean) to authenticated;

create function public.respaldo() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if public.mi_gestor() is distinct from 'principal' then raise exception 'Acceso reservado'; end if;
 return jsonb_build_object('version',1,'productos',(select coalesce(jsonb_agg(p),'[]') from public.productos p),'gestores',(select coalesce(jsonb_agg(to_jsonb(g)-'usuario'),'[]') from public.gestores g),'clientes',(select coalesce(jsonb_agg(c),'[]') from public.clientes c),'pedidos',(select coalesce(jsonb_agg(o),'[]') from public.pedidos o));
end $$;
create function public.restaurar(p_datos jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.mi_gestor() is distinct from 'principal' then raise exception 'Acceso reservado'; end if;
 if p_datos->'version' is distinct from '1'::jsonb or jsonb_typeof(p_datos->'productos') is distinct from 'array' or jsonb_typeof(p_datos->'gestores') is distinct from 'array' or jsonb_typeof(p_datos->'clientes') is distinct from 'array' or jsonb_typeof(p_datos->'pedidos') is distinct from 'array' then raise exception 'Respaldo no válido'; end if;
 insert into public.productos select * from jsonb_populate_recordset(null::public.productos,p_datos->'productos') on conflict(sku) do update set grupo=excluded.grupo,nombre=excluded.nombre,detalles=excluded.detalles,imagen=excluded.imagen,precio=excluded.precio;
 insert into public.gestores(codigo,nombre,telefono,porcentaje,cesion) select codigo,nombre,telefono,porcentaje,cesion from jsonb_populate_recordset(null::public.gestores,p_datos->'gestores') on conflict(codigo) do update set nombre=excluded.nombre,telefono=excluded.telefono,porcentaje=excluded.porcentaje,cesion=excluded.cesion;
 insert into public.clientes select * from jsonb_populate_recordset(null::public.clientes,p_datos->'clientes') on conflict(telefono) do update set nombre=excluded.nombre,provincia=excluded.provincia,municipio=excluded.municipio,actualizado=excluded.actualizado;
 insert into public.pedidos select * from jsonb_populate_recordset(null::public.pedidos,p_datos->'pedidos') on conflict(id) do update set creado=excluded.creado,gestor=excluded.gestor,telefono=excluded.telefono,nombre=excluded.nombre,provincia=excluded.provincia,municipio=excluded.municipio,nota=excluded.nota,articulos=excluded.articulos,estado=excluded.estado,base=excluded.base,envio=excluded.envio,gestion=excluded.gestion,neto=excluded.neto,adicional=excluded.adicional;
end $$;
revoke all on function public.respaldo(),public.restaurar(jsonb) from public;
grant execute on function public.respaldo(),public.restaurar(jsonb) to authenticated;
