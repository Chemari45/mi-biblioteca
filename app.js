'use strict';
const P='miBiblioteca:';
const $=s=>document.querySelector(s);
function leer(k,d){try{const v=localStorage.getItem(P+k);return v===null?d:JSON.parse(v)}catch(e){return d}}
function guardar(k,v){localStorage.setItem(P+k,JSON.stringify(v));if(k!=='geminiClave'&&window.SyncApp)SyncApp.changed()}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
let libros=leer('libros',[]);
let vista='libros';
let orden=leer('orden','titulo');
let busqueda='';

function guardarLibros(){guardar('libros',libros)}
function claveGemini(){return leer('geminiClave','')}

async function gemini(prompt,archivo){
  const clave=claveGemini();
  if(!clave)throw new Error('Falta tu clave de Gemini. Pégala en Ajustes. Sin clave puedes añadir libros a mano igual.');
  const partes=[{text:prompt}];
  if(archivo)partes.push(archivo);
  const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',{
    method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':clave},
    body:JSON.stringify({contents:[{parts:partes}]})});
  const datos=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error('Gemini ha respondido con error: '+((datos.error&&datos.error.message)||r.status)+'. Revisa la clave en Ajustes.');
  const texto=datos.candidates&&datos.candidates[0]&&datos.candidates[0].content&&datos.candidates[0].content.parts.map(p=>p.text||'').join('');
  if(!texto)throw new Error('Gemini no ha devuelto respuesta. Inténtalo otra vez.');
  return texto;
}
function extraerJSON(texto){
  const i=texto.indexOf('{'),j=texto.lastIndexOf('}');
  if(i<0||j<i)throw new Error('La IA no ha devuelto los datos del libro. Inténtalo otra vez o añádelo a mano.');
  return JSON.parse(texto.slice(i,j+1));
}
const PROMPT_LIBRO='Devuelve SOLO un objeto JSON válido, sin texto fuera, con esta forma: {"titulo":"...","autor":"...","genero":"...","sinopsis":"..."}. La sinopsis en español, de 3 a 5 frases, sin destripar el final. El género en una o dos palabras (novela negra, thriller, histórica, ciencia ficción, ensayo...). Si no conoces el libro, dilo en la sinopsis y deja el género como "Sin clasificar". No inventes datos.';

async function fotoAInlineData(file){
  const b64=await new Promise((res,rej)=>{const rd=new FileReader();rd.onload=()=>res(String(rd.result).split(',')[1]);rd.onerror=rej;rd.readAsDataURL(file)});
  return {inlineData:{mimeType:file.type||'image/jpeg',data:b64}};
}
async function fotoMiniatura(file){
  const url=URL.createObjectURL(file);
  const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=url});
  const escala=Math.min(1,300/img.width);
  const c=document.createElement('canvas');c.width=Math.round(img.width*escala);c.height=Math.round(img.height*escala);
  c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  URL.revokeObjectURL(url);
  return c.toDataURL('image/jpeg',0.75);
}

function nuevoLibro(d){
  return {id:'l'+Date.now()+Math.floor(Math.random()*9999),titulo:d.titulo||'Sin título',autor:d.autor||'Autor desconocido',
    genero:d.genero||'Sin clasificar',sinopsis:d.sinopsis||'',portada:d.portada||'',
    leido:false,estado:d.estado||'',fechaLectura:'',nota:0,comentario:'',anadido:new Date().toISOString().slice(0,10)};
}

function ordenar(lista){
  const l=[...lista];
  const cmp=(a,b)=>String(a).localeCompare(String(b),'es',{sensitivity:'base'});
  if(orden==='autor')l.sort((a,b)=>cmp(a.autor,b.autor)||cmp(a.titulo,b.titulo));
  else if(orden==='genero')l.sort((a,b)=>cmp(a.genero,b.genero)||cmp(a.titulo,b.titulo));
  else l.sort((a,b)=>cmp(a.titulo,b.titulo));
  return l;
}
function filtrar(lista){
  if(!busqueda)return lista;
  const q=busqueda.toLowerCase();
  return lista.filter(b=>(b.titulo+' '+b.autor+' '+b.genero).toLowerCase().includes(q));
}

function tarjetaLibro(b,enLecturas){
  const estrellas=[1,2,3,4,5].map(n=>`<button data-nota="${n}" data-id="${b.id}" class="${b.nota>=n?'on':''}" aria-label="${n} estrellas">★</button>`).join('');
  return `<article class="card" id="libro-${b.id}"><div class="libro">
    ${b.portada?`<img class="portada" src="${b.portada}" alt="Portada de ${esc(b.titulo)}">`:`<div class="portada sin-portada">📕</div>`}
    <div style="flex:1;min-width:0">
      <h3>${esc(b.titulo)}</h3>
      <div class="autor">${esc(b.autor)}</div>
      <div class="meta">${esc(b.genero)}${b.leido?' · ✅ Leído'+(b.fechaLectura?' el '+esc(b.fechaLectura):''):''}${b.estado==='leyendo'?' · 📖 Leyendo ahora':''}${b.estado==='quiero'?' · ⭐ Quiero leerlo':''}</div>
      ${b.sinopsis?`<p class="sinopsis">${esc(b.sinopsis)}</p>`:''}
      ${enLecturas||b.leido?`<div class="estrellas">${estrellas}</div>
      <label class="campo">Fecha en que lo terminaste<input type="date" data-fecha="${b.id}" value="${esc(b.fechaLectura)}"></label>
      <label class="campo">Tu comentario<textarea rows="2" data-comentario="${b.id}" placeholder="Qué te pareció...">${esc(b.comentario)}</textarea></label>`:''}
      <div class="acciones">
        ${b.leido?`<button data-accion="noleido" data-id="${b.id}">↩ Marcar como no leído</button>`
                 :`<button class="leido" data-accion="leido" data-id="${b.id}">✅ Marcar como leído</button>
                   ${b.estado==='leyendo'?`<button data-accion="dejar" data-id="${b.id}">⏸ Dejar de leerlo</button>`:`<button data-accion="leyendo" data-id="${b.id}">📖 Estoy leyéndolo</button>`}`}
        <button data-accion="editar" data-id="${b.id}">✏️ Editar</button>
        <button data-accion="borrar" data-id="${b.id}">🗑️ Borrar</button>
      </div>
    </div></div></article>`;
}

function listaHTML(lista,enLecturas){
  if(!lista.length)return `<div class="card vacio">${enLecturas?'Todavía no has marcado ningún libro como leído.<br>En «Mis libros», toca «✅ Marcar como leído» y aparecerá aquí.':'Tu biblioteca está vacía.<br>Haz una foto a la portada de un libro y la IA lo añade solo.'}</div>`;
  let html='',grupoActual=null;
  for(const b of lista){
    if(orden!=='titulo'){
      const g=orden==='autor'?b.autor:b.genero;
      if(g!==grupoActual){grupoActual=g;html+=`<h2 class="grupo">${esc(g)}</h2>`}
    }
    html+=tarjetaLibro(b,enLecturas);
  }
  return html;
}

function controlesHTML(){
  return `<div class="buscador"><span class="lupa">🔍</span>
    <input id="buscar" type="search" placeholder="Buscar por título, autor o género..." value="${esc(busqueda)}" aria-label="Buscar por título, autor o género">
    <button class="ajustes-orden" id="btn-orden" aria-label="Ordenar">🎚️</button>
  </div>
  <div class="fila orden-fila" role="group" aria-label="Ordenar por">
    <button class="chip ${orden==='titulo'?'on':''}" data-orden="titulo">Por título (A-Z)</button>
    <button class="chip ${orden==='autor'?'on':''}" data-orden="autor">Por autor</button>
    <button class="chip ${orden==='genero'?'on':''}" data-orden="genero">Por género</button>
  </div>`;
}

const COLORES_LOMO=['#1e6b4a','#c98a1b','#7a2e3a','#26355e','#b6542a','#1f6f6b','#e8dfc8','#33402e','#5b3a6e','#8c2b2b','#24507a','#6b7c2a'];
function colorLomo(b){
  let h=0;const t=String(b.titulo||'');
  for(let i=0;i<t.length;i++)h=(h*31+t.charCodeAt(i))>>>0;
  return COLORES_LOMO[h%COLORES_LOMO.length];
}
function statsHTML(){
  const leyendo=libros.filter(b=>b.estado==='leyendo'&&!b.leido).length;
  const leidos=libros.filter(b=>b.leido).length;
  return `<div class="stats">
    <div class="stat"><span class="ico">📚</span><div class="num">${libros.length}</div><div class="que">Libros</div></div>
    <div class="stat"><span class="ico">📖</span><div class="num">${leyendo}</div><div class="que">Leyendo</div></div>
    <div class="stat"><span class="ico">✅</span><div class="num">${leidos}</div><div class="que">Leídos</div></div>
  </div>`;
}
function estanteriaHTML(lista){
  if(!lista.length)return '';
  let html='<h2 class="seccion">📚 Mis estanterías</h2><div class="estanteria">';
  for(let i=0;i<lista.length;i+=7){
    const balda=lista.slice(i,i+7);
    html+='<div class="balda"><div class="lomos">'+balda.map(b=>{
      const c=colorLomo(b),claro=c==='#e8dfc8';
      return `<button class="lomo" data-lomo="${b.id}" title="${esc(b.titulo)} — ${esc(b.autor)}" style="background:${c};${claro?'color:#4a3f28':''}"><span class="tit">${esc(b.titulo)}</span><span class="aut">${esc(b.autor)}</span></button>`;
    }).join('')+(balda.length<4?'<span class="planta">🪴</span>':'')+'</div><div class="tabla"></div></div>';
  }
  html+='</div><p class="balda-pie"><b>'+lista.length+' libro'+(lista.length===1?'':'s')+'</b> en la estantería · toca un lomo para ir a su ficha</p>';
  return html;
}

function vistaLibros(){
  const lista=ordenar(filtrar(libros));
  $('#main').innerHTML=`
  ${controlesHTML()}
  ${statsHTML()}
  ${estanteriaHTML(lista)}
  <div class="card">
    <h2 style="margin-top:0">Añadir un libro</h2>
    <p class="hint">Haz una foto a la portada y la IA de Gemini saca el título, el autor, el género y una pequeña sinopsis. La foto se envía a Google con tu clave; la clave se guarda solo en este dispositivo.</p>
    <label class="foto"><span class="cam">📷</span><span>Añadir foto de portada<small>Sube la portada de tu libro</small></span><span class="flecha">›</span><input id="foto-portada" type="file" accept="image/*" capture="environment" hidden></label>
    <div id="estado-foto"></div>
    <label class="campo">O dime el título y el autor<input id="manual-titulo" placeholder="Ej.: La sombra del viento, Carlos Ruiz Zafón"></label>
    <button class="grande oro" id="manual-ia">🤖 Buscar sinopsis con IA y añadir</button>
    <button class="grande" id="manual-sin-ia">Añadir a mano, sin IA</button>
    <div id="estado-manual"></div>
  </div>
  ${bloqueRecomendacion()}
  ${listaHTML(lista,false)}`;
  enlazarComunes();enlazarRecomendacion();
  $('#foto-portada').onchange=async e=>{
    const f=e.target.files[0];if(!f)return;
    const estado=$('#estado-foto');estado.innerHTML='<div class="resultado info">🤖 Leyendo la portada…</div>';
    try{
      const [mini,inline]=await Promise.all([fotoMiniatura(f),fotoAInlineData(f)]);
      const respuesta=await gemini('Esta es la portada de un libro. Identifica el libro y '+PROMPT_LIBRO,inline);
      const d=extraerJSON(respuesta);d.portada=mini;
      libros.push(nuevoLibro(d));guardarLibros();vistaLibros();
      alert('✅ Añadido: «'+d.titulo+'» de '+d.autor);
    }catch(err){estado.innerHTML='<div class="resultado mal">'+esc(err.message)+'</div>'}
  };
  $('#manual-ia').onclick=async()=>{
    const texto=$('#manual-titulo').value.trim();
    const estado=$('#estado-manual');
    if(!texto){estado.innerHTML='<div class="resultado mal">Escribe primero el título, y el autor si lo sabes.</div>';return}
    estado.innerHTML='<div class="resultado info">🤖 Buscando el libro…</div>';
    try{
      const respuesta=await gemini('El libro es: '+texto+'. '+PROMPT_LIBRO);
      const d=extraerJSON(respuesta);
      libros.push(nuevoLibro(d));guardarLibros();vistaLibros();
      alert('✅ Añadido: «'+d.titulo+'» de '+d.autor);
    }catch(err){estado.innerHTML='<div class="resultado mal">'+esc(err.message)+'</div>'}
  };
  $('#manual-sin-ia').onclick=()=>{
    const texto=$('#manual-titulo').value.trim();
    if(!texto){$('#estado-manual').innerHTML='<div class="resultado mal">Escribe primero el título.</div>';return}
    const partes=texto.split(',').map(s=>s.trim());
    libros.push(nuevoLibro({titulo:partes[0],autor:partes[1]||'Autor desconocido'}));
    guardarLibros();vistaLibros();
  };
}

function bloqueRecomendacion(){
  const rec=leer('recomendacion',null);
  let html=`<div class="card"><h2 style="margin-top:0">🤖 Recomendación de la semana</h2>
  <p class="hint">La IA analiza lo que tienes, lo que estás leyendo y lo que ya has leído, te ordena los pendientes y te recomienda uno de tu biblioteca y otro que no tienes.</p>`;
  if(rec&&rec.datos){
    const d=rec.datos;
    html+=`<p class="meta">Del ${esc(rec.fecha)}</p>`;
    if(d.analisis)html+=`<p class="sinopsis">${esc(d.analisis)}</p>`;
    if(Array.isArray(d.orden)&&d.orden.length){
      html+=`<h3>Orden de lectura aconsejado</h3><ol>${d.orden.map(t=>`<li>${esc(t)}</li>`).join('')}</ol>`;
    }
    if(d.deTuBiblioteca){
      html+=`<h3>De tu biblioteca, sigue con este</h3><p class="sinopsis"><b>${esc(d.deTuBiblioteca.titulo)}</b> — ${esc(d.deTuBiblioteca.autor)}<br>${esc(d.deTuBiblioteca.porque||'')}</p>
      <div class="acciones"><button class="leido" data-rec="aceptar-propio" data-titulo="${esc(d.deTuBiblioteca.titulo)}">✅ Acepto, lo leo</button>
      <button data-rec="rechazar">Ahora no</button></div>`;
    }
    if(d.nuevo){
      html+=`<h3>Y uno que no tienes</h3><p class="sinopsis"><b>${esc(d.nuevo.titulo)}</b> — ${esc(d.nuevo.autor)}<br>${esc(d.nuevo.porque||'')}</p>
      <div class="acciones"><button class="leido" data-rec="aceptar-nuevo">✅ Acepto, añádelo a mi biblioteca</button>
      <button data-rec="rechazar">Ahora no</button></div>`;
    }
  }
  html+=`<p class="hint">Cada lunes, al abrir la app, la recomendación se renueva sola.</p>
  <div id="rec-estado"></div></div>`;
  return html;
}
async function generarRecomendacion(){
  const estado=$('#rec-estado');
  if(!libros.length){estado.innerHTML='<div class="resultado mal">Primero añade algún libro a tu biblioteca.</div>';return}
  estado.innerHTML='<div class="resultado info">🤖 Analizando tu biblioteca…</div>';
  const resumen=libros.map(b=>({titulo:b.titulo,autor:b.autor,genero:b.genero,leido:b.leido,leyendo:b.estado==='leyendo',nota:b.nota||null,comentario:b.comentario||''}));
  try{
    const respuesta=await gemini('Eres el bibliotecario personal de Chemari. Esta es su biblioteca en JSON: '+JSON.stringify(resumen)+'. Analiza qué tiene, qué está leyendo ahora y qué ha leído y cómo lo valoró. Devuelve SOLO un objeto JSON válido, sin texto fuera, con esta forma: {"analisis":"2 o 3 frases sobre sus gustos y lo que está leyendo","orden":["título pendiente 1","título pendiente 2"],"deTuBiblioteca":{"titulo":"un libro sin leer de su biblioteca","autor":"...","porque":"por qué le conviene seguir con este, 2 frases"},"nuevo":{"titulo":"un libro que NO está en su biblioteca","autor":"...","genero":"...","sinopsis":"3 frases sin destripar el final","porque":"por qué le gustaría, 2 frases"}}. En "orden" pon solo títulos pendientes de su biblioteca, en el orden en que le aconsejas leerlos. No inventes libros que no existan.');
    const datos=extraerJSON(respuesta);
    guardar('recomendacion',{fecha:new Date().toISOString().slice(0,10),datos});
    render();
  }catch(err){estado.innerHTML='<div class="resultado mal">'+esc(err.message)+'</div>'}
}
let recIntentada=false;
function lunesDeEstaSemana(){
  const hoy=new Date();const dia=(hoy.getDay()+6)%7;
  const lunes=new Date(hoy.getFullYear(),hoy.getMonth(),hoy.getDate()-dia);
  return lunes.toISOString().slice(0,10);
}
function comprobarRecomendacionSemanal(){
  if(recIntentada)return;
  const rec=leer('recomendacion',null);
  const toca=!rec||!rec.fecha||rec.fecha<lunesDeEstaSemana();
  if(toca&&libros.length&&claveGemini()&&(vista==='libros'||vista==='lecturas')){
    recIntentada=true;
    generarRecomendacion();
  }
}
function enlazarRecomendacion(){
  comprobarRecomendacionSemanal();
  document.querySelectorAll('[data-rec]').forEach(b=>b.onclick=()=>{
    const rec=leer('recomendacion',null);if(!rec||!rec.datos)return;
    if(b.dataset.rec==='aceptar-propio'){
      const titulo=(rec.datos.deTuBiblioteca||{}).titulo||'';
      const libro=libros.find(x=>x.titulo.toLowerCase()===titulo.toLowerCase())||libros.find(x=>x.titulo.toLowerCase().includes(titulo.toLowerCase()));
      if(libro){libro.estado='leyendo';guardarLibros();alert('📖 «'+libro.titulo+'» marcado como «leyendo ahora».');render()}
      else alert('No encuentro ese título en tu biblioteca.');
    }
    if(b.dataset.rec==='aceptar-nuevo'){
      const n=rec.datos.nuevo;if(!n)return;
      if(libros.some(x=>x.titulo.toLowerCase()===String(n.titulo).toLowerCase())){alert('Ese libro ya está en tu biblioteca.');return}
      libros.push(nuevoLibro({titulo:n.titulo,autor:n.autor,genero:n.genero,sinopsis:n.sinopsis,estado:'quiero'}));
      guardarLibros();alert('⭐ «'+n.titulo+'» añadido a Mis libros como «quiero leerlo».');render();
    }
    if(b.dataset.rec==='rechazar'){alert('Vale, queda para otra semana. Puedes pedir una recomendación nueva cuando quieras.')}
  });
}

function vistaLeyendo(){
  const leyendo=ordenar(filtrar(libros.filter(b=>b.estado==='leyendo'&&!b.leido)));
  $('#main').innerHTML=`${bloqueRecomendacion()}${controlesHTML()}
  <p class="hint">${leyendo.length} libro${leyendo.length===1?'':'s'} en curso. Cuando lo termines, márcalo como leído y pasará a «Mis lecturas».</p>
  ${leyendo.length?listaHTML(leyendo,false):'<div class="card vacio">No estás leyendo ningún libro ahora mismo.<br>En «Mis libros», toca «📖 Estoy leyéndolo» y aparecerá aquí.</div>'}`;
  enlazarComunes();enlazarRecomendacion();
}

function vistaLecturas(){
  const leidos=ordenar(filtrar(libros.filter(b=>b.leido)));
  $('#main').innerHTML=`${bloqueRecomendacion()}${controlesHTML()}
  <p class="hint">${leidos.length} libro${leidos.length===1?'':'s'} leído${leidos.length===1?'':'s'}. Siguen estando también en «Mis libros».</p>
  ${listaHTML(leidos,true)}`;
  enlazarComunes();enlazarRecomendacion();
}

function vistaAjustes(){
  $('#main').innerHTML=`
  <div class="card"><h2 style="margin-top:0">🤖 IA de Gemini</h2>
    <p class="hint">La clave se guarda solo en este dispositivo, nunca en la app publicada. Las fotos de portada y los títulos que busques se envían a Google Gemini con tu clave. Sin clave, la biblioteca funciona igual añadiendo libros a mano.</p>
    <label class="campo">Tu clave de Gemini<input id="aj-clave" type="password" placeholder="Pégala aquí" value="${esc(claveGemini())}"></label>
    <button class="grande verde" id="aj-guardar-clave">Guardar clave en este dispositivo</button>
  </div>
  <div class="card"><h2 style="margin-top:0">💾 Copia de seguridad</h2>
    <p class="hint">Exporta tu biblioteca a un archivo. Si cambias de móvil, lo importas y sigues igual. La clave de Gemini NO va en la copia.</p>
    <button class="grande" id="aj-exportar">Exportar copia</button>
    <label class="campo">Importar copia<input id="aj-importar" type="file" accept=".json,application/json"></label>
  </div>
  <div class="card" id="sync-box"></div>`;
  if(window.SyncApp)SyncApp.draw();
  $('#aj-guardar-clave').onclick=()=>{guardar('geminiClave',$('#aj-clave').value.trim());alert('Clave guardada solo en este dispositivo.')};
  $('#aj-exportar').onclick=()=>{
    const blob=new Blob([JSON.stringify({libros},null,2)],{type:'application/json'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='mi-biblioteca-copia.json';a.click();
  };
  $('#aj-importar').onchange=async e=>{
    const f=e.target.files[0];if(!f)return;
    try{const d=JSON.parse(await f.text());
      if(!Array.isArray(d.libros))throw new Error('formato');
      libros=d.libros;guardarLibros();alert('✅ Copia importada: '+libros.length+' libros.');irA('libros');
    }catch(err){alert('Ese archivo no es una copia válida de Mi biblioteca.')}
  };
}

function enlazarComunes(){
  const buscar=$('#buscar');
  if(buscar)buscar.oninput=()=>{busqueda=buscar.value;const pos=buscar.selectionStart;render();const n=$('#buscar');n.focus();n.setSelectionRange(pos,pos)};
  document.querySelectorAll('[data-orden]').forEach(b=>b.onclick=()=>{orden=b.dataset.orden;guardar('orden',orden);render()});
  const btnOrden=$('#btn-orden');
  if(btnOrden)btnOrden.onclick=()=>{orden=orden==='titulo'?'autor':orden==='autor'?'genero':'titulo';guardar('orden',orden);render()};
  document.querySelectorAll('[data-lomo]').forEach(b=>b.onclick=()=>{
    const ficha=document.getElementById('libro-'+b.dataset.lomo);
    if(ficha)ficha.scrollIntoView({behavior:'smooth',block:'start'});
  });
  document.querySelectorAll('[data-accion]').forEach(b=>b.onclick=()=>{
    const libro=libros.find(x=>x.id===b.dataset.id);if(!libro)return;
    if(b.dataset.accion==='leido'){libro.leido=true;libro.estado='';if(!libro.fechaLectura)libro.fechaLectura=new Date().toISOString().slice(0,10)}
    if(b.dataset.accion==='noleido'){libro.leido=false}
    if(b.dataset.accion==='leyendo'){libro.estado='leyendo'}
    if(b.dataset.accion==='dejar'){libro.estado=''}
    if(b.dataset.accion==='borrar'){
      if(!confirm('¿Borrar «'+libro.titulo+'» de tu biblioteca? Se borra también de Mis lecturas.'))return;
      libros=libros.filter(x=>x.id!==libro.id);
    }
    if(b.dataset.accion==='editar'){
      const titulo=prompt('Título',libro.titulo);if(titulo===null)return;
      const autor=prompt('Autor',libro.autor);if(autor===null)return;
      const genero=prompt('Género',libro.genero);if(genero===null)return;
      const sinopsis=prompt('Sinopsis',libro.sinopsis);if(sinopsis===null)return;
      Object.assign(libro,{titulo:titulo.trim()||libro.titulo,autor:autor.trim()||libro.autor,genero:genero.trim()||libro.genero,sinopsis:sinopsis.trim()});
    }
    guardarLibros();render();
  });
  document.querySelectorAll('[data-nota]').forEach(b=>b.onclick=()=>{
    const libro=libros.find(x=>x.id===b.dataset.id);if(!libro)return;
    libro.nota=Number(b.dataset.nota);guardarLibros();render();
  });
  document.querySelectorAll('[data-fecha]').forEach(i=>i.onchange=()=>{
    const libro=libros.find(x=>x.id===i.dataset.fecha);if(libro){libro.fechaLectura=i.value;guardarLibros()}
  });
  document.querySelectorAll('[data-comentario]').forEach(i=>i.onchange=()=>{
    const libro=libros.find(x=>x.id===i.dataset.comentario);if(libro){libro.comentario=i.value;guardarLibros()}
  });
}

function render(){
  document.querySelectorAll('.tab').forEach(t=>t.classList.remove('on'));
  $('#tab-'+vista).classList.add('on');
  if(vista==='libros')vistaLibros();
  else if(vista==='leyendo')vistaLeyendo();
  else if(vista==='lecturas')vistaLecturas();
  else vistaAjustes();
}
function irA(v){vista=v;render();window.scrollTo(0,0)}
$('#tab-libros').onclick=()=>irA('libros');
$('#tab-leyendo').onclick=()=>irA('leyendo');
$('#tab-lecturas').onclick=()=>irA('lecturas');
$('#tab-ajustes').onclick=()=>irA('ajustes');

/* Voz: «añade el libro X de Y», «he leído X», «busca X» */
const micro=$('#micro');
micro.onclick=()=>{
  const Rec=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Rec){alert('Este navegador no deja dictar por voz. Prueba en Chrome y permite el micrófono.');return}
  const r=new Rec();r.lang='es-ES';r.interimResults=false;
  micro.classList.add('escuchando');micro.textContent='🔴';
  r.onresult=async e=>{
    const texto=e.results[0][0].transcript.trim();
    const bajo=texto.toLowerCase();
    try{
      if(/^(he leído|he leido|marca como leído|marca como leido)\s+/.test(bajo)){
        const nombre=bajo.replace(/^(he leído|he leido|marca como leído|marca como leido)\s+/,'');
        const libro=libros.find(b=>b.titulo.toLowerCase().includes(nombre)||nombre.includes(b.titulo.toLowerCase()));
        if(libro){libro.leido=true;if(!libro.fechaLectura)libro.fechaLectura=new Date().toISOString().slice(0,10);guardarLibros();irA('lecturas');alert('✅ «'+libro.titulo+'» marcado como leído.')}
        else alert('No encuentro ese libro en tu biblioteca: «'+texto+'»');
      }else if(/^(busca|buscar)\s+/.test(bajo)){
        busqueda=texto.replace(/^(busca|buscar)\s+/i,'');irA('libros');
      }else{
        const limpio=texto.replace(/^(añade|anade|añadir|agrega|mete)\s+(el\s+libro\s+)?/i,'');
        irA('libros');
        const campo=$('#manual-titulo');if(campo)campo.value=limpio;
        const btn=$('#manual-ia');if(btn)btn.click();
      }
    }catch(err){alert(err.message)}
  };
  r.onerror=e=>{alert('No he podido escuchar ('+e.error+'). Revisa el permiso del micrófono en Chrome.')};
  r.onend=()=>{micro.classList.remove('escuchando');micro.textContent='🎤'};
  r.start();
};

$('#update-btn').onclick=async()=>{
  if('serviceWorker' in navigator){
    const regs=await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map(r=>r.update()));
  }
  location.reload();
};
window.__biblioRefresh=()=>{libros=leer('libros',[]);orden=leer('orden','titulo');render()};
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
render();
