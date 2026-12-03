import { proyecto, clavePublica } from './config.js';

const grupos = [
 ['estacion','Estaciones de energía y kits solares','EST',38], ['bateria','Baterías','BAT',20],
 ['inversor','Inversores y controladores','INV',15], ['acc','Cables, terminales y protecciones','ACC',21],
 ['frio','Refrigeración y hielo','FRI',23], ['clima','Climatización y ventiladores','CLI',17],
 ['moto','Motos y scooters','MOT',18], ['ebike','Bicis, patinetes y triciclos','EBI',16],
 ['hogar','Cocina y hogar','HOG',17], ['audio','Audio','AUD',5], ['herr','Herramientas','HER',9]
];
const semillas = grupos.flatMap(([grupo,,prefijo,total]) => Array.from({length:total}, (_,i) => {
 const sku = `${prefijo}-${String(i+1).padStart(3,'0')}`;
 return {sku,grupo,nombre:'',detalles:'',imagen:`img/${sku}.webp`,precio:null};
}));
const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normal = value => String(value).toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'');
const moneda = new Intl.NumberFormat('es-CU',{style:'currency',currency:'USD',currencyDisplay:'code'});
const dinero = centavos => moneda.format(Number(centavos)/100);
const grupoNombre = code => grupos.find(g=>g[0]===code)?.[1] || code;
const nombre = p => p.nombre || `${grupoNombre(p.grupo)} · ${p.sku}`;
const numPedido = id => `PED-${id.toUpperCase()}`;
const wa = (tel,texto) => `https://wa.me/${tel}?text=${encodeURIComponent(texto)}`;
const parametros = new URLSearchParams(location.search);
const referido = parametros.get('ref') || parametros.get('g') || '';
let productos = semillas, grupo = '', limite = 24, db, gestor, carrito = {}, intento;
try { carrito = Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem('encargos-carrito') || localStorage.getItem('cart') || '{}')).filter(([sku,q])=>semillas.some(p=>p.sku===sku) && Number.isInteger(q) && q>0 && q<=99)); } catch {}

function imagen(ruta) {
 try { const url = new URL(ruta, location.href); return ['http:','https:'].includes(url.protocol) ? escape(ruta) : ''; } catch { return ''; }
}
function foto(p,clase='') {
 return `<img class="${clase}" src="${imagen(p.imagen)}" alt="${escape(nombre(p))}" loading="lazy" decoding="async">`;
}
function aviso(texto) {
 $('aviso').textContent = texto;
 clearTimeout(aviso.timer);
 aviso.timer = setTimeout(()=> $('aviso').textContent='',2400);
}
function categorias() {
 $('categorias').innerHTML = [['','Todos'],...grupos].map(([id,titulo]) => `<button type="button" data-grupo="${id}" aria-pressed="${id===grupo}">${escape(titulo)}</button>`).join('');
}
function render() {
 const texto = normal($('buscar').value.trim());
 const visibles = productos.filter(p=>(!grupo || p.grupo===grupo) && normal(`${p.sku} ${nombre(p)} ${p.detalles} ${grupoNombre(p.grupo)}`).includes(texto));
 $('resultados').textContent = `${visibles.length} ${visibles.length===1?'producto':'productos'}`;
 $('productos').innerHTML = visibles.slice(0,limite).map(p=>`<article class="tarjeta"><button type="button" class="foto" data-ficha="${escape(p.sku)}" aria-label="Ver ficha de ${escape(nombre(p))}">${foto(p)}</button><div class="interior"><span class="etiqueta">${escape(grupoNombre(p.grupo))}</span><h3>${escape(nombre(p))}</h3><small>${escape(p.sku)}</small><span class="importe">${p.precio===null?'Por cotizar':dinero(p.precio)}</span><small>${escape(p.detalles ? p.detalles.slice(0,115) : 'Consulta los detalles')}</small><button type="button" class="primario" data-agregar="${escape(p.sku)}">+ Agregar</button></div></article>`).join('') || '<p>No encontramos productos.</p>';
 $('mas').hidden = visibles.length<=limite;
}
function ficha(sku) {
 const p = productos.find(p=>p.sku===sku);
 if (!p) return;
 $('detalle').innerHTML = `${foto(p,'foto-ficha')}<p class="etiqueta">${escape(grupoNombre(p.grupo))}</p><h3>${escape(nombre(p))}</h3><p>${p.precio===null?'Por cotizar':dinero(p.precio)}</p><p class="pre">${escape(p.detalles || 'Solicita las especificaciones al cotizar.')}</p><button class="primario" data-agregar="${escape(sku)}">Agregar al pedido</button>`;
 $('ficha').showModal();
}
function lineas() {
 return Object.entries(carrito).flatMap(([sku,cantidad])=>{
  const producto = productos.find(p=>p.sku===sku);
  return producto ? [{producto,sku,cantidad}] : [];
 });
}
function actualizarCarrito() {
 try { localStorage.setItem('encargos-carrito',JSON.stringify(carrito)); } catch {}
 const items = lineas();
 $('cantidad').textContent = items.reduce((s,i)=>s+i.cantidad,0);
 $('articulos').innerHTML = items.map(({producto,sku,cantidad})=>`<div class="pedido-linea fila"><div><strong>${escape(nombre(producto))}</strong><br><small>${producto.precio===null?'Por cotizar':dinero(producto.precio)}</small></div><div><button type="button" data-quitar="${escape(sku)}" aria-label="Quitar una unidad de ${escape(nombre(producto))}">−</button> ${cantidad} <button type="button" data-agregar="${escape(sku)}" aria-label="Agregar una unidad de ${escape(nombre(producto))}">+</button></div></div>`).join('') || '<p>Tu pedido está vacío.</p>';
 const conocidos=items.filter(i=>i.producto.precio!==null);
 $('subtotal').textContent = conocidos.length ? `Subtotal orientativo de artículos con importe ${dinero(conocidos.reduce((s,i)=>s+i.cantidad*i.producto.precio,0))}` : '';
 $('solicitud').hidden = !items.length;
}
function cambiar(sku, ajuste) {
 const cantidad = Math.min(99,(carrito[sku]||0)+ajuste);
 if (cantidad>0) carrito[sku]=cantidad;
 else delete carrito[sku];
 intento=undefined;
 $('estado-pedido').textContent='';
 $('notificar').hidden=true;
 actualizarCarrito();
 if(ajuste>0 && !$('carrito').open) aviso('Producto agregado');
}
async function verificar(peticion) {
 const {data,error} = await peticion;
 if (error) throw Error(error.message);
 return data;
}
function telefono(value) {
 const texto = value.trim();
 if (!/^\+?[0-9 ().-]+$/.test(texto)) return '';
 let numero = texto.replace(/\D/g,'');
 if (!texto.startsWith('+') && numero.length===8) numero='53'+numero;
 return /^[1-9]\d{7,14}$/.test(numero) ? numero : '';
}
$('solicitud').addEventListener('submit',async evento=>{
 evento.preventDefault();
 const form=evento.currentTarget, datos=new FormData(form), salida=$('estado-pedido');
 const tel=telefono(datos.get('telefono'));
 if (!tel) { salida.textContent='Escribe un WhatsApp válido con código de país o un número cubano de ocho cifras.'; return; }
 if (!db) { salida.textContent='El registro de solicitudes aún no está habilitado.'; return; }
 const items=lineas(), boton=form.querySelector('button');
 const solicitud={p_ref:referido,p_tel:tel,p_nombre:datos.get('nombre').trim(),p_prov:datos.get('provincia').trim(),p_muni:datos.get('municipio').trim(),p_nota:datos.get('nota'),p_carrito:items.map(({sku,cantidad})=>({sku,cantidad}))};
 const huella=JSON.stringify(solicitud);
 if (intento?.huella!==huella) intento={huella,id:crypto.randomUUID()};
 const id=intento.id;
 boton.disabled=true;
 salida.textContent='Registrando solicitud…';
 try {
  const pedido=await verificar(db.rpc('registrar',{...solicitud,p_id:id}));
  const enlace=$('notificar');
  enlace.href=wa(pedido.telefono,`Hola, ${pedido.nombre}. Soy ${solicitud.p_nombre}. Registré la solicitud ${numPedido(pedido.id)} para ${solicitud.p_muni}, ${solicitud.p_prov}.\n\n${items.map(i=>`${i.cantidad} × ${nombre(i.producto)} (${i.sku})`).join('\n')}\n\n¿Puedes confirmarme el importe y el plazo?`);
  enlace.hidden=false;
  salida.textContent=`Solicitud registrada. ${numPedido(pedido.id)}`;
  carrito={}; intento=undefined; form.reset(); actualizarCarrito();
 } catch(error) { salida.textContent=error.message; }
 finally { boton.disabled=false; }
});

async function legado() {
 const respuesta=await fetch('catalog.json');
 if (!respuesta.ok) return null;
 return respuesta.json();
}
function aplicarLegado(datos, origen) {
 return origen.map(p=>({...p,nombre:datos.n?.[p.sku] || p.nombre,grupo:datos.c?.[p.sku] || p.grupo,imagen:datos.i?.[p.sku] || p.imagen}));
}
async function cargar() {
 productos=await verificar(db.from('productos').select('*').order('sku'));
 render(); actualizarCarrito();
}
async function paginar(tabla, columna, ascendente=true) {
 const filas=[];
 for(let inicio=0;;inicio+=500) {
  const lote=await verificar(db.from(tabla).select('*').order(columna,{ascending:ascendente}).order(tabla==='pedidos'?'id':columna).range(inicio,inicio+499));
  filas.push(...lote);
  if(lote.length<500) return filas;
 }
}
function tabla(encabezados, filas) {
 return `<div class="tabla"><table><thead><tr>${encabezados.map(s=>`<th scope="col">${escape(s)}</th>`).join('')}</tr></thead><tbody>${filas.map(f=>`<tr>${f.map(s=>`<td>${escape(s)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function enlaceReferido(codigo) {
 const url=new URL(location.href);
 url.search=''; url.hash=''; url.searchParams.set('ref',codigo);
 return url.href;
}
function detallePedido(o) {
 const completado=o.estado==='Completado';
 const mercado=o.articulos.reduce((s,i)=>s+(i.precio||0)*i.cantidad,0);
 const importe=(etiqueta,campo,valor)=>`<label>${etiqueta}<input name="${campo}" type="number" min="0" max="10000000" step="0.01" value="${(valor/100).toFixed(2)}" required ${completado?'disabled':''}></label>`;
 return `<details class="bloque"><summary>${escape(o.nombre)} · ${escape(o.estado)} · ${escape(o.creado.slice(0,10))}</summary><p>${numPedido(o.id)}<br>${escape(o.gestor)} · +${escape(o.telefono)} · ${escape(o.municipio)}, ${escape(o.provincia)}</p><ul>${o.articulos.map(i=>`<li>${i.cantidad} × ${escape(i.nombre || i.sku)} (${escape(i.sku)})</li>`).join('')}</ul><p class="pre">${escape(o.nota)}</p><form data-cotizar="${o.id}"><div class="dos">${importe('Artículos (USD)','base',o.estado==='Recibido'?mercado:o.base)}${importe('Envío (USD)','envio',o.envio)}${importe('Gestión (USD)','gestion',o.gestion)}</div>${completado?`<strong>Total cerrado ${dinero(Number(o.base)+Number(o.envio)+Number(o.gestion))}</strong>`:'<div class="acciones"><button name="guardar" value="cotizar" class="primario">Enviar cotización</button><button name="guardar" value="cerrar">Marcar completado</button></div>'}<a class="boton" data-whatsapp target="_blank" rel="noopener noreferrer" hidden>Abrir borrador en WhatsApp</a><output></output></form></details>`;
}
async function panel() {
 const salida=$('estado-panel'), contenido=$('privado');
 contenido.hidden=true;
 $('acceso').hidden=false;
 if (!db) { salida.textContent='Conecta la base de datos para habilitar el acceso.'; $('acceso').hidden=true; return; }
 const sesion=(await verificar(db.auth.getSession())).session;
 if (!sesion) { salida.textContent=''; return; }
 const codigo=await verificar(db.rpc('mi_gestor'));
 if (!codigo) { await db.auth.signOut(); salida.textContent='Tu cuenta todavía no está vinculada a un gestor.'; return; }
 $('acceso').hidden=true;
 salida.textContent='Cargando panel…';
 const esPrincipal=codigo==='principal';
 const [equipo,pedidos,clientes]=await Promise.all([paginar('gestores','codigo'),paginar('pedidos','creado',false),esPrincipal?paginar('clientes','telefono'):[]]);
 gestor=equipo.find(g=>g.codigo===codigo);
 const ventas=pedidos.filter(o=>o.estado==='Completado');
 const total=ventas.reduce((s,o)=>s+Number(o.base)+Number(o.envio)+Number(o.gestion),0);
 const sumar=(lista,campo)=>lista.reduce((s,o)=>s+Number(o[campo]),0);
 const comision=sumar(ventas.filter(o=>o.gestor===codigo),'neto')+(esPrincipal?sumar(ventas,'adicional'):0);
 contenido.innerHTML=`<div class="fila"><div><strong>${escape(gestor.nombre)}</strong><br><small>${esPrincipal?'Administradora principal':'Gestor subordinado'}</small></div><div class="acciones"><button id="refrescar">Actualizar</button><button id="salir">Cerrar sesión</button></div></div><label>Tu enlace de referido<input readonly value="${escape(enlaceReferido(codigo))}"></label><button id="copiar">Copiar enlace</button><div class="metricas"><div>Ventas cerradas <strong>${ventas.length}</strong></div><div>Total vendido <strong>${dinero(total)}</strong></div><div>${esPrincipal?'Comisión de la administradora':'Tu comisión neta'} <strong>${dinero(comision)}</strong></div>${esPrincipal?`<div>Comisión adicional <strong>${dinero(sumar(ventas,'adicional'))}</strong></div>`:''}</div><h3>Bandeja de pedidos</h3>${pedidos.map(detallePedido).join('') || '<p>No hay pedidos registrados.</p>'}${esPrincipal?administracion(equipo,ventas,clientes):''}`;
 contenido.hidden=false;
 salida.textContent='';
 $('refrescar').onclick=()=>panel().catch(errorPanel);
 $('salir').onclick=async()=>{try {await verificar(db.auth.signOut()); gestor=null; contenido.replaceChildren(); await panel();} catch(error){errorPanel(error);}};
 $('copiar').onclick=()=>navigator.clipboard.writeText(enlaceReferido(codigo)).then(()=>salida.textContent='Enlace copiado.').catch(errorPanel);
 if(esPrincipal) activarAdministracion();
}
function administracion(equipo,ventas,clientes) {
 const listado=equipo.map(g=>{
  const propias=ventas.filter(o=>o.gestor===g.codigo);
  return `<form class="bloque" data-gestor="${escape(g.codigo)}"><strong>${escape(g.nombre)}</strong><span>${propias.length} ventas · Comisión neta ${dinero(propias.reduce((s,o)=>s+Number(o.neto),0))}</span><div class="dos"><label>Comisión (%)<input name="porcentaje" type="number" min="0" max="100" step="0.01" required value="${g.porcentaje}"></label><label>Cesión a la principal (%)<input name="cesion" type="number" min="0" max="100" step="0.01" required value="${g.cesion}"></label></div><label>Enlace de catálogo<input readonly value="${escape(enlaceReferido(g.codigo))}"></label><button>Guardar porcentajes</button><output></output></form>`;
 }).join('');
 return `<details class="bloque"><summary>Equipo y comisiones</summary>${listado}</details><details class="bloque"><summary>Historial de clientes (${clientes.length})</summary>${tabla(['Nombre','WhatsApp','Provincia','Municipio','Último registro'],clientes.map(c=>[c.nombre,'+'+c.telefono,c.provincia,c.municipio,c.actualizado.slice(0,10)]))}</details><details class="bloque"><summary>Editar catálogo</summary><label>Producto<select id="elegir-producto">${productos.map(p=>`<option value="${escape(p.sku)}">${escape(p.sku)} · ${escape(nombre(p))}</option>`).join('')}</select></label><div id="editor"></div><button id="migrar">Importar catálogo anterior</button></details><details class="bloque"><summary>Respaldo y restauración</summary><div class="acciones"><button id="exportar">Descargar respaldo</button><label>Elegir respaldo<input id="archivo" type="file" accept=".json,application/json"></label><button id="importar">Restaurar respaldo</button></div></details>`;
}
function editor() {
 const p=productos.find(p=>p.sku===$('elegir-producto').value);
 if (!p) return;
 $('editor').innerHTML=`<form data-producto="${escape(p.sku)}"><label>Nombre<input name="nombre" value="${escape(p.nombre)}" maxlength="150"></label><label>Grupo<select name="grupo">${grupos.map(([id,titulo])=>`<option value="${id}" ${id===p.grupo?'selected':''}>${escape(titulo)}</option>`).join('')}</select></label><label>Características<textarea name="detalles" maxlength="2000">${escape(p.detalles)}</textarea></label><label>Ruta o URL de la imagen<input name="imagen" value="${escape(p.imagen)}" required maxlength="500"></label><label>Importe orientativo (USD)<input name="precio" type="number" min="0" max="1000000" step="0.01" value="${p.precio===null?'':p.precio/100}"></label><button class="primario">Guardar producto</button><output></output></form>`;
}
function errorPanel(error) { $('estado-panel').textContent=error.message; }
function activarAdministracion() {
 $('elegir-producto').onchange=editor; editor();
 $('migrar').onclick=async()=>{
  try {
   const datos=await legado();
   if(!datos) throw Error('No se encontró el catálogo anterior.');
   const respaldo=await verificar(db.rpc('respaldo'));
   const nuevos=aplicarLegado(respaldo.productos,[]);
   void nuevos;
   const cambios=aplicarLegado(datos,respaldo.productos);
   const originales=new Map(respaldo.productos.map(p=>[p.sku,p]));
   const editados=cambios.filter(p=>JSON.stringify(p)!==JSON.stringify(originales.get(p.sku)));
   await verificar(db.rpc('restaurar',{p_datos:{version:1,productos:editados,gestores:[],clientes:[],pedidos:[]}}));
   await cargar(); await panel(); $('estado-panel').textContent=`${editados.length} fichas importadas.`;
  } catch(error){errorPanel(error);}
 };
 $('exportar').onclick=async()=>{
  try {
   const datos=await verificar(db.rpc('respaldo'));
   const enlace=document.createElement('a');
   enlace.href=URL.createObjectURL(new Blob([JSON.stringify(datos,null,2)],{type:'application/json'}));
   enlace.download=`respaldo-encargos-${new Date().toISOString().slice(0,10)}.json`;
   enlace.click(); setTimeout(()=>URL.revokeObjectURL(enlace.href),1000);
  } catch(error){errorPanel(error);}
 };
 $('importar').onclick=async()=>{
  try {
   const archivo=$('archivo').files[0];
   if(!archivo) throw Error('Elige un respaldo.');
   const datos=JSON.parse(await archivo.text());
   if(!confirm('¿Combinar el respaldo y reemplazar los registros que coincidan?')) return;
   await verificar(db.rpc('restaurar',{p_datos:datos}));
   await cargar(); await panel(); $('estado-panel').textContent='Respaldo restaurado.';
  } catch(error){errorPanel(error);}
 };
}
$('acceso').addEventListener('submit',async evento=>{
 evento.preventDefault();
 const form=evento.currentTarget, boton=form.querySelector('button');
 boton.disabled=true;
 try { await verificar(db.auth.signInWithPassword(Object.fromEntries(new FormData(form)))); form.reset(); await panel(); }
 catch(error){ errorPanel(error); }
 finally { boton.disabled=false; }
});
$('privado').addEventListener('submit',async evento=>{
 evento.preventDefault();
 const form=evento.target, salida=form.querySelector('output'), datos=Object.fromEntries(new FormData(form));
 const botones=[...form.querySelectorAll('button')]; botones.forEach(b=>b.disabled=true);
 try {
  if(form.dataset.producto) {
   if(!imagen(datos.imagen.trim())) throw Error('Revisa la ruta de imagen.');
   datos.imagen=datos.imagen.trim(); datos.precio=datos.precio===''?null:Math.round(Number(datos.precio)*100);
   await verificar(db.from('productos').update(datos).eq('sku',form.dataset.producto).select('sku').single());
   await cargar(); salida.textContent='Producto guardado.';
  }
  if(form.dataset.gestor) {
   await verificar(db.from('gestores').update(datos).eq('codigo',form.dataset.gestor).select('codigo').single());
   salida.textContent='Porcentajes guardados.';
  }
  if(form.dataset.cotizar) {
   const cerrar=evento.submitter?.value==='cerrar';
   if(cerrar && !confirm('¿Confirmas que la venta se cerró? Se registrarán las comisiones.')) return;
   const o=await verificar(db.rpc('cotizar',{p_id:form.dataset.cotizar,p_base:Math.round(datos.base*100),p_envio:Math.round(datos.envio*100),p_gestion:Math.round(datos.gestion*100),p_cerrar:cerrar}));
   if(cerrar) { await panel(); $('estado-panel').textContent='Venta completada y comisiones registradas.'; return; }
   const total=Number(o.base)+Number(o.envio)+Number(o.gestion);
   const texto=`Hola, ${o.nombre}. Te enviamos la cotización ${numPedido(o.id)} de Encargos USA.\n\n${o.articulos.map(i=>`${i.cantidad} × ${i.nombre || i.sku} (${i.sku})`).join('\n')}\n\nArtículos: ${dinero(o.base)}\nEnvío: ${dinero(o.envio)}\nGestión: ${dinero(o.gestion)}\nTotal: ${dinero(total)}\nDestino: ${o.municipio}, ${o.provincia}.\n\nResponde a este mensaje para confirmar o consultar el plazo.`;
   const enlace=form.querySelector('[data-whatsapp]'); enlace.href=wa(o.telefono,texto); enlace.hidden=false;
   form.closest('details').querySelector('summary').textContent=`${o.nombre} · Cotizado · ${o.creado.slice(0,10)}`;
   salida.textContent='Cotización guardada. Confirma el envío en WhatsApp.';
   window.open(enlace.href,'_blank','noopener,noreferrer');
  }
 } catch(error){salida.textContent=error.message;}
 finally{botones.forEach(b=>b.disabled=false);}
});
$('categorias').addEventListener('click',evento=>{
 const boton=evento.target.closest('[data-grupo]');
 if (!boton) return;
 grupo=boton.dataset.grupo; limite=24; categorias(); render();
 $('categorias').querySelector('[aria-pressed=true]').focus({preventScroll:true});
});
$('buscar').addEventListener('input',()=>{limite=24;render();});
$('mas').onclick=()=>{const anterior=limite;limite+=24;render();$('productos').children[anterior]?.querySelector('button')?.focus();};
$('abrir-carrito').onclick=()=>{actualizarCarrito();$('carrito').showModal();};
$('abrir-panel').onclick=()=>{$('panel').showModal();panel().catch(errorPanel);};
$('solicitud').addEventListener('input',()=>{if(!$('solicitud').querySelector('button').disabled) intento=undefined;});
document.addEventListener('click',evento=>{
 const boton=evento.target.closest('button');
 if (!boton) return;
 if(boton.hasAttribute('data-cerrar')) boton.closest('dialog').close();
 if(boton.dataset.ficha) ficha(boton.dataset.ficha);
 if(boton.dataset.agregar) cambiar(boton.dataset.agregar,1);
 if(boton.dataset.quitar) cambiar(boton.dataset.quitar,-1);
});
document.addEventListener('error',evento=>{
 const foto=evento.target;
 if (foto instanceof HTMLImageElement) {
  foto.hidden=true;
  if(foto.parentElement.classList.contains('foto')) foto.parentElement.append('Imagen no disponible');
 }
},true);
if($('banner').complete && !$('banner').naturalWidth) $('banner').hidden=true;
categorias(); render(); actualizarCarrito();
try {
 const datos=await legado();
 if(datos?.b && imagen(datos.b)) { $('banner').hidden=false; $('banner').src=datos.b; }
 if(datos && !(proyecto && clavePublica)) {productos=aplicarLegado(datos,semillas); render(); actualizarCarrito();}
} catch {}
if(proyecto && clavePublica) {
 try {
  const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
  db=createClient(proyecto,clavePublica);
  await cargar();
  setInterval(()=>{if(!document.hidden)cargar().catch(()=>{});},60000);
 } catch { aviso('No se pudo cargar el catálogo compartido.'); }
}
if(parametros.get('p')) ficha(parametros.get('p'));
