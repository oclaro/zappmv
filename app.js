
import { createClient } from '@supabase/supabase-js';
import { support } from './support.js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const client = url && key ? createClient(url, key) : null;
const statuses = ['Placed','Picking','Ready for pickup','Out for delivery','Delivered'];

const allCategories = 'All groceries';
const pageSize = 24;
const categoryDetails = {
  'Produce': ['Fruit & vegetables','🥑','produce'],
  'Dairy & eggs': ['Dairy & eggs','🥚','dairy'],
  'Pantry': ['Pantry staples','🍚','pantry'],
  'Drinks': ['Drinks','🥥','drinks']
};
const hero = "<section class=\"hero\"><div class=\"hero-copy\"><span class=\"eyebrow\">Grocery delivery in Malé</span><h1>Fresh groceries, delivered.</h1><p>From fruit and veg to pantry staples, shop your everyday essentials in Malé.</p><button type=\"button\" data-act=\"shop\">Shop groceries</button></div><div class=\"hero-image\"><img src=\"https://images.unsplash.com/photo-1573246123716-6b1782bfc499?auto=format&amp;fit=crop&amp;w=1000&amp;q=80\" width=\"1000\" height=\"660\" alt=\"\" fetchpriority=\"high\"></div></section><div class=\"service\"><span><svg width=\"19\" height=\"19\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M20 10c0 5-8 10-8 10s-8-5-8-10a8 8 0 1 1 16 0Z\"/><circle cx=\"12\" cy=\"10\" r=\"2.5\"/></svg>Delivery across Malé</span><span><svg width=\"19\" height=\"19\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"3\" y=\"6\" width=\"18\" height=\"12\" rx=\"2\"/><circle cx=\"12\" cy=\"12\" r=\"2.5\"/></svg>Cash on delivery</span><span><svg width=\"19\" height=\"19\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"5\" cy=\"17\" r=\"3\"/><circle cx=\"19\" cy=\"17\" r=\"3\"/><path d=\"m5 17 4-8h4l4 8m-5-10h4m-4 10 2-4\"/></svg><b id=\"delivery-cost\">Delivery fee at checkout</b></span></div>";
const categoryName = value => categoryDetails[value]?.[0] ?? value;
const catalogCategories = () => [allCategories,...new Set([...Object.keys(categoryDetails),...products.map(p=>p.category)])];
let shown=pageSize,sort='default',catalogReady=false,collection='';
const collections={arrivals:'New arrivals',offers:'Offers'};

const wards = ['Henveiru','Galolhu','Machchangolhi','Maafannu'];
const roles = ['customer','picker','driver','admin','superadmin'];
let session = null, role = null, products = [], orders = [], team = [], fee = 0;
let tab = 'shop', category = allCategories, query = '', mode = 'login', cart = {}, request = null;
let loadVersion = 0, busy = false, authBusy = false, loading = false;
const $ = id => document.getElementById(id);
const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = value => 'MVR '+Number(value).toFixed(2);
const title = value => value[0].toUpperCase()+value.slice(1);
const orderNo = value => 'ZAPP-'+String(value).padStart(4,'0');
const btn = (label, act, value='', cls='') => '<button type="button" class="'+cls+'" data-act="'+act+'" data-value="'+safe(value)+'">'+safe(label)+'</button>';
const options = (values, current) => values.map(v=>'<option value="'+safe(v)+'"'+(v===current?' selected':'')+'>'+safe(roles.includes(v)?title(v):v)+'</option>').join('');
const notice = message => {$('notice').textContent=message};
const errorText = error => error?.message || 'Something went wrong. Please try again.';
const localKey = () => 'zappmv-cart-'+(session?.user.id ?? 'guest');
function getCart(key) { try { return JSON.parse(localStorage.getItem(key)) ?? {} } catch { return {} } }
function saveCart() { localStorage.setItem(localKey(),JSON.stringify(cart)) }
function count() { return Object.values(cart).reduce((total,qty)=>total+qty,0) }
function findProduct(id) { return products.find(p=>p.id===Number(id)) }
function unbox(result) { if(result.error) throw result.error; return result.data }
async function rpc(name, params) { return unbox(await client.rpc(name,params)) }

async function load() {
  if(!client) return;
  const generation=++loadVersion;
  const identity=session?.user.id;
  const [catalog, settings, profile]=await Promise.all([
    client.from('products').select('*').order('id'),
    client.from('settings').select('fee').eq('id',1).single(),
    identity?client.from('profiles').select('role').eq('id',identity).single():null
  ]);
  if(generation!==loadVersion)return;
  const nextRole=profile?unbox(profile).role:null;
  const [nextOrders,nextTeam]=await Promise.all([
    nextRole?rpc('list_orders'):[],
    nextRole==='superadmin'?rpc('list_team'):[]
  ]);
  if(generation!==loadVersion)return;
  products=unbox(catalog);catalogReady=true;fee=unbox(settings).fee;role=nextRole;orders=nextOrders;team=nextTeam;loading=false;
  render();
}
function reload(){
  load().catch(error=>{loading=false;render();notice(errorText(error))});
}
async function updateSession(event, next) {
  const previous=session?.user.id;
  session=next;
  if(previous!==next?.user.id || event==='INITIAL_SESSION'){
    loading=Boolean(next);role=null;orders=[];team=[];tab='shop';request=null;
    cart=getCart(localKey());
    if(next){
      const guest=getCart('zappmv-cart-guest');
      if(Object.keys(guest).length && !Object.keys(cart).length){
        cart=guest;saveCart();localStorage.removeItem('zappmv-cart-guest');
      }
    }
    if($('dialog').open && event!=='PASSWORD_RECOVERY')$('dialog').close();
  }
  if(event==='PASSWORD_RECOVERY'){mode='recover';showAuth()}
  render();
  reload();
}

function categoryCards(){
  return catalogCategories().slice(1,5).map(value=>{
    const [label,art,tone]=categoryDetails[value]??[value,'🛒',''];
    return '<button type="button" class="category-card" data-act="category" data-value="'+safe(value)+'" data-tone="'+tone+'"><span class="category-label">'+safe(label)+'</span><span class="category-art" aria-hidden="true">'+art+'</span></button>';
  }).join('');
}
function isOffer(p){
  return p.stock>0&&Number(p.regular_price)>Number(p.price);
}
function latestFirst(a,b){
  return (Date.parse(b.created_at||'')-Date.parse(a.created_at||''))||b.id-a.id;
}
function newestProducts(){
  return products.filter(p=>p.stock>0&&Date.parse(p.created_at)>=Date.now()-30*86400000).sort(latestFirst);
}
function collectionSection(type){
  const arrivals=type==='arrivals';
  const items=arrivals?newestProducts():products.filter(isOffer);
  const heading=collections[type];
  return '<section class="collection" aria-labelledby="'+type+'-title"><div class="section-title"><h2 id="'+type+'-title">'+heading+'</h2>'+
    (items.length?btn('View all','collection',type,'text-button'):'')+'</div>'+
    (items.length?'<div class="grid collection-grid">'+items.slice(0,4).map(productCard).join('')+'</div>':'<p class="muted collection-empty">'+(catalogReady?(arrivals?'No new products in the last 30 days.':'There are no active offers right now.'):'Loading groceries…')+'</p>')+'</section>';
}
function matchingProducts(){
  const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const source=collection==='arrivals'?newestProducts():collection==='offers'?products.filter(isOffer):products;
  const result=source.filter(p=>{
    const searchable=[p.name,categoryName(p.category),p.category,p.unit].join(' ').toLowerCase();
    return (category===allCategories||category===p.category)&&terms.every(term=>searchable.includes(term));
  });
  if(sort==='price-up')result.sort((a,b)=>a.price-b.price||a.id-b.id);
  else if(sort==='price-down')result.sort((a,b)=>b.price-a.price||a.id-b.id);
  else if(sort==='name')result.sort((a,b)=>a.name.localeCompare(b.name));
  else if(collection!=='arrivals')result.sort((a,b)=>Number(b.stock>0)-Number(a.stock>0)||a.id-b.id);
  return result;
}
function quantityControl(p){
  const qty=cart[p.id]||0;
  if(qty)return '<div class="quantity"><button type="button" data-act="remove" data-value="'+p.id+'" aria-label="Remove one '+safe(p.name)+'">−</button><span aria-label="Quantity">'+qty+'</span><button type="button" data-act="add" data-value="'+p.id+'" aria-label="Add one '+safe(p.name)+'" '+(qty>=p.stock?'disabled':'')+'>+</button></div>';
  if(!p.stock)return '<span class="sold">Sold out</span>';
  return '<button type="button" class="quick-add" data-act="add" data-value="'+p.id+'" aria-label="Add '+safe(p.name)+' to basket">Add</button>';
}
function productCard(p){
  const photo=typeof p.image_url==='string'&&/^https:\/\//i.test(p.image_url)?p.image_url:null;
  const art=photo?'<img src="'+safe(photo)+'" width="160" height="120" loading="lazy" alt="">':safe(p.icon||'🛒');
  const deal=isOffer(p);
  const saving=deal?Math.floor((Math.round(p.regular_price*100)-Math.round(p.price*100))*100/Math.round(p.regular_price*100)):0;
  const badge=deal?'<span class="offer-badge">'+(saving>0?saving+'% off':'Offer')+'</span>':'';
  const prices='<div class="card-prices"><strong>'+money(p.price)+'</strong>'+(deal?'<del aria-label="Regular price '+money(p.regular_price)+'">'+money(p.regular_price)+'</del>':'')+'</div>';
  return '<article class="card" data-product="'+p.id+'"><div class="art" aria-hidden="true">'+art+'</div>'+badge+'<h3>'+safe(p.name)+'</h3><small>'+safe(p.unit)+'</small><div class="price">'+prices+'<div data-quantity="'+p.id+'">'+quantityControl(p)+'</div></div></article>';
}
function renderCatalog(){
  if(!$('products'))return;
  const trimmedQuery=query.trim();
  $('discovery').hidden=Boolean(trimmedQuery)||category!==allCategories||Boolean(collection);
  $('catalog-title').textContent=trimmedQuery?'Search results':collection?collections[collection]:category===allCategories?'Shop groceries':categoryName(category);
  $('clear-search').hidden=!query;
  $('collection-back').hidden=!collection;
  const result=matchingProducts();
  $('result-count').textContent=catalogReady?result.length+' '+(result.length===1?'product':'products')+(trimmedQuery?' for “'+trimmedQuery+'”':''):'';
  $('products').innerHTML=result.length?result.slice(0,shown).map(productCard).join(''):
    '<div class="empty"><h3>'+(catalogReady?'No groceries found':'Loading groceries…')+'</h3>'+(catalogReady?'<p>Try another search or browse all categories.</p>'+btn('Show all groceries','clear-filters'):'')+'</div>';
  $('more').innerHTML=result.length>shown?btn('Show more products','more'):'';
  document.querySelectorAll('.filters [data-value]').forEach(chip=>{
    const active=chip.dataset.value===category;
    chip.classList.toggle('selected',active);
    chip.setAttribute('aria-pressed',String(active));
  });
}
function renderBasketButtons(){
  const customer=!session||role==='customer';
  const quantity=count();
  $('bag').hidden=!customer;
  $('bag').textContent=quantity?'Basket · '+quantity:'Basket';
  const total=Object.entries(cart).reduce((sum,[id,qty])=>sum+(findProduct(id)?.price??0)*qty,0);
  const mobileBasket=$('mobile-bag');
  mobileBasket.hidden=!customer||!quantity;
  mobileBasket.innerHTML='<span>Basket · '+quantity+'</span><span>'+money(total)+'</span>';
  document.body.classList.toggle('has-cart',customer&&quantity>0);
}
function renderShop(){
  const container=$('view');
  container.innerHTML='<div id="discovery"><nav class="shop-shortcuts" aria-label="Browse the store"><button type="button" data-act="shop">Shop all</button><button type="button" data-act="jump" data-value="category-title">Categories</button><button type="button" data-act="jump" data-value="arrivals-title">New arrivals</button><button type="button" data-act="jump" data-value="offers-title">Offers</button></nav>'+hero+'<section aria-labelledby="category-title"><div class="section-title"><h2 id="category-title">Popular categories</h2></div><div class="categories">'+categoryCards()+'</div></section>'+collectionSection('arrivals')+collectionSection('offers')+'</div>'+
    '<section id="groceries" aria-labelledby="catalog-title"><div id="collection-back" hidden>'+btn('Back to all groceries','clear-filters','','text-button')+'</div><div class="row cataloghead"><div><h2 id="catalog-title" tabindex="-1">Shop groceries</h2><p id="result-count" class="muted" aria-live="polite"></p></div><div class="catalog-tools"><label for="sort">Sort by</label><select id="sort"><option value="default">Recommended</option><option value="price-up">Price low to high</option><option value="price-down">Price high to low</option><option value="name">Name A–Z</option></select></div></div>'+
    '<nav class="filters" aria-label="Grocery categories">'+catalogCategories().map(c=>btn(categoryName(c),'category',c)).join('')+'</nav><div class="grid" id="products"></div><div id="more" class="more"></div></section>';
  if(catalogReady)$('delivery-cost').textContent=Number(fee)>0?money(fee)+' delivery':'Free delivery';
  $('sort').value=sort;
  $('sort').onchange=event=>{sort=event.target.value;shown=pageSize;renderCatalog()};
  renderCatalog();
}
function goToCatalog(){
  $('catalog-title')?.focus({preventScroll:true});
  $('groceries')?.scrollIntoView({block:'start',behavior:'smooth'});
}
function queue(){
  const actions={picker:{0:'Start picking',1:'Mark ready for pickup'},driver:{2:'Claim delivery',3:'Mark delivered'}};
  return orders.length?orders.map(o=>{
    const action=actions[role]?.[o.status];
    return '<article class="panel"><div class="row"><strong>'+orderNo(o.id)+'</strong><span class="spacer"></span><span class="badge">'+statuses[o.status]+'</span></div>'+
      (o.address?'<p>'+safe(o.name)+' · '+safe(o.ward)+' · '+safe(o.address)+'<br><a href="tel:'+encodeURIComponent(o.phone)+'">'+safe(o.phone)+'</a></p>':'')+
      '<ul>'+o.items.map(i=>'<li>'+i.qty+' × '+safe(i.name)+' <small>('+safe(i.unit)+')</small></li>').join('')+'</ul>'+
      '<div class="row"><strong>'+money(o.total)+'</strong><small>Cash on delivery</small></div>'+
      (action?'<p>'+btn(action,'advance',o.id,'primary')+'</p>':'')+'</article>';
  }).join(''):'<div class="panel muted">No orders here yet.</div>';
}

const shopInfo = {
  faq: ['Frequently asked questions','<details><summary>Where do you deliver?</summary><p>We deliver in Malé, Maldives. Choose your ward and enter your building, street and flat at checkout.</p></details><details><summary>How do I pay?</summary><p>Orders are paid in cash on delivery. The delivery fee and total appear in your basket before you place the order.</p></details><details><summary>Where can I track my order?</summary><p>Sign in and open My orders to see your order status.</p></details>'],
  contact: ['Contact us', () => '<p>For help with an order, have your order number ready. You’ll find it under My orders.</p>'+contactLinks()],
  returns: ['Returns & refunds', () => support.returns ? '<p>'+safe(support.returns)+'</p>'+contactLinks() : '<p>Keep your order number and make a note of any missing, damaged or incorrect items. The store’s return and refund terms will be posted here when they’re available.</p>'],
  privacy: ['Privacy', '<p>When you make an account, zappmv uses your email address to sign you in and send account emails. When you place an order, we use your name, phone number and address to fulfill it. Your assigned driver can see delivery details.</p><p>Supabase provides account and order storage. Your browser stores your session and basket.</p>']
};
function socialLinks(){
  return support.socials.filter(item=>/^https:\/\//i.test(item.url)).map(item=>'<a href="'+safe(item.url)+'" target="_blank" rel="noopener noreferrer">'+safe(item.name)+'</a>').join('');
}
function contactLinks(){
  const phone=support.phone ? '<p><a href="tel:'+safe(support.phone.replace(/[^\d+]/g,''))+'">'+safe(support.phone)+'</a></p>' : '';
  const email=support.email ? '<p><a href="mailto:'+safe(support.email)+'">'+safe(support.email)+'</a></p>' : '';
  return phone+email || '<p class="muted">Support phone and email will be published here once available.</p>';
}
function showInfo(value){
  if(!Object.hasOwn(shopInfo,value))return;
  const [heading,content]=shopInfo[value];
  modal(heading,'<div class="info-content">'+(typeof content==='function'?content():content)+'</div>');
}
function renderFooter(){
  const socials=socialLinks();
  $('footer-links').innerHTML=['faq','contact','returns','privacy'].map(key=>btn(key==='faq'?'FAQ':shopInfo[key][0],'info',key,'footer-button')).join('');
  $('footer-socials').innerHTML=socials;
  $('footer-socials').parentElement.hidden=!socials;
  $('footer-contact').innerHTML=support.phone||support.email?contactLinks():'';
}

function inventory(){
  return '<h2>Inventory</h2><div class="panel">'+products.map(p=>'<form class="editor line" data-form="inventory" data-id="'+p.id+'"><strong>'+safe(p.name)+'</strong><label>Price (MVR)<input name="price" type="number" min="0.01" max="9999999.99" step="0.01" required value="'+p.price+'"></label><label>Regular price (optional)<input name="regular" type="number" min="0.01" max="9999999.99" step="0.01" value="'+(p.regular_price??'')+'"></label><label>Stock<input name="stock" type="number" min="0" max="2147483647" step="1" required value="'+p.stock+'"></label><button>Save</button></form>').join('')+'</div>';
}
function render(){
  const shopper=!session||role==='customer';
  $('account').textContent=session?'Sign out':'Sign in';
  $('access').textContent=session?(role?title(role):'Account'):'';
  $('access').hidden=!session||role==='customer';
  $('searchbox').hidden=!shopper||!client;
  renderBasketButtons();
  if(!client){$('view').innerHTML='<div class="panel">The store is temporarily unavailable.</div>';return}
  if(loading){$('view').innerHTML='<p>Loading your account…</p>';return}
  if(shopper){
    if(tab==='orders'){
      $('view').innerHTML='<nav class="tabs" aria-label="Customer navigation">'+btn('Shop','tab','shop')+btn('My orders','tab','orders','selected')+'</nav><div class="row"><h1>My orders</h1><div class="spacer"></div>'+btn('Refresh','refresh')+'</div>'+queue();
    }else {
      renderShop();
      if(session)$('view').insertAdjacentHTML('afterbegin','<nav class="tabs customer-tabs" aria-label="Customer navigation">'+btn('Shop','tab','shop','selected')+btn('My orders','tab','orders')+'</nav>');
    }
    return;
  }
  if(!roles.includes(role)){$('view').innerHTML='<p>Account details could not load.</p>'+btn('Retry','refresh');return}
  const headings={picker:'Picking queue',driver:'Delivery queue',admin:'Store operations',superadmin:'Store administration'};
  $('view').innerHTML='<div class="row"><h1>'+headings[role]+'</h1><div class="spacer"></div>'+btn('Refresh','refresh')+'</div>'+
    (role==='superadmin'?'<h2>Account roles</h2><div class="panel">'+team.map(p=>'<form class="row line" data-form="role" data-id="'+safe(p.id)+'"><strong>'+safe(p.email)+'</strong><span class="spacer"></span><select name="role" aria-label="Role for '+safe(p.email)+'" '+(p.id===session.user.id?'disabled':'')+'>'+options(roles,p.role)+'</select>'+(p.id===session.user.id?'':'<button>Save</button>')+'</form>').join('')+'</div><h2>Delivery settings</h2><div class="panel"><form data-form="fee"><label>Malé delivery fee (MVR)<input name="fee" type="number" min="0" max="9999999.99" step="0.01" value="'+fee+'" required></label><button class="primary">Save fee</button></form></div>':'')+
    (['admin','superadmin'].includes(role)?inventory()+'<h2>All orders</h2>':'')+queue();
}
function modal(heading, contents){
  $('modal').innerHTML='<div class="row"><h2 id="dialog-title">'+heading+'</h2><span class="spacer"></span>'+btn('Close','close')+'</div>'+contents+'<p id="modal-message" role="status"></p>';
  if(!$('dialog').open)$('dialog').showModal();
}
let authEmail='';
function showAuth(){
  if(!client){notice('Supabase is not configured.');return}
  const names={login:'Sign in',register:'Create account',reset:'Reset password',recover:'Choose a new password'};

  const email=mode==='recover'?'':'<label>Email<input name="email" type="email" required autocomplete="username" value="'+safe(authEmail)+'"></label>';
  const password=mode==='reset'?'':'<label>'+(mode==='recover'?'New password':'Password')+'<input name="password" type="password" required minlength="'+(mode==='login'?1:8)+'" autocomplete="'+(mode==='login'?'current-password':'new-password')+'"></label>';
  const confirm=mode==='recover'?'<label>Confirm new password<input name="confirm" type="password" required minlength="8" autocomplete="new-password"></label>':'';
  const visibility=password?'<label class="password-visibility"><input type="checkbox" id="show-password"> Show password</label>':'';
  modal(names[mode],'<form data-form="auth">'+email+password+confirm+visibility+'<button class="primary">'+(mode==='reset'?'Email reset link':mode==='recover'?'Save and verify password':names[mode])+'</button></form>'+
    (mode==='login'?'<div class="tabs">'+btn('Create account','auth','register')+btn('Forgot password','auth','reset')+'</div>':mode!=='recover'?'<p>'+btn('Back to sign in','auth','login')+'</p>':''));
}
function showCart(){
  const lines=Object.entries(cart).map(([id,qty])=>({p:findProduct(id),qty})).filter(item=>item.p);
  const total=lines.reduce((sum,{p,qty})=>sum+p.price*qty,Number(fee));
  modal('Your basket',!lines.length?'<div class="empty"><h3>Your basket is empty</h3><p>Add a few groceries to get started.</p>'+btn('Keep shopping','close','','primary')+'</div>':
    lines.map(({p,qty})=>'<div class="row line"><strong>'+safe(p.name)+'</strong><span class="spacer"></span><button type="button" data-act="remove" data-value="'+p.id+'" aria-label="Remove one '+safe(p.name)+'">−</button>'+qty+'<button type="button" data-act="add" data-value="'+p.id+'" aria-label="Add one '+safe(p.name)+'" '+(qty>=p.stock?'disabled':'')+'>+</button></div>').join('')+
    '<div class="basket-summary"><div class="row"><span>Subtotal</span><strong>'+money(total-Number(fee))+'</strong></div><div class="row"><span>Delivery</span><strong>'+money(fee)+'</strong></div><div class="row"><strong>Total</strong><strong>'+money(total)+'</strong></div></div>'+
    (!session?btn('Sign in to check out','auth','login','primary'):
    '<form data-form="checkout"><label>Name<input name="name" required maxlength="80" autocomplete="name"></label><label>Phone<input name="phone" type="tel" required minlength="7" maxlength="20" autocomplete="tel"></label><label>Ward<select name="ward">'+options(wards,wards[0])+'</select></label><label>Building, street and flat<input name="address" required maxlength="160" autocomplete="street-address"></label><p class="muted">Cash on delivery</p><button class="primary">Place order</button></form>'));
}
async function authSubmit(fields){
  const email=fields.email?.trim(), password=fields.password;
  if(email)authEmail=email;
  const redirect=window.location.origin;
  if(mode==='login'){
    unbox(await client.auth.signInWithPassword({email,password}));$('dialog').close();notice('Signed in.');
  }else if(mode==='register'){
    const result=unbox(await client.auth.signUp({email,password,options:{emailRedirectTo:redirect}}));
    if(result.session){$('dialog').close();notice('Account created.')}
    else $('modal-message').textContent='Check your email for the confirmation link.';
  }else if(mode==='reset'){
    unbox(await client.auth.resetPasswordForEmail(email,{redirectTo:redirect}));
    $('modal-message').textContent='If that email has an account, a reset link will arrive shortly.';
  }else{

    if(password!==fields.confirm)throw new Error('The new passwords do not match.');
    const recoveryEmail=session?.user.email;
    if(!recoveryEmail)throw new Error('Open a fresh password reset link and try again.');
    authEmail=recoveryEmail;
    unbox(await client.auth.updateUser({password}));
    try{
      unbox(await client.auth.signInWithPassword({email:recoveryEmail,password}));
    }catch{
      mode='login';
      showAuth();
      $('modal-message').textContent='The password was saved, but automatic sign-in could not be verified. Try signing in with the new password.';
      return;
    }
    mode='login';
    $('dialog').close();
    notice('New password saved and verified. Use it the next time you sign in.');
  }
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-act]');
  if(!button||busy||authBusy)return;
  const {act,value}=button.dataset;
  notice('');
  if(act==='info'){showInfo(value);return}
  if(act==='account'){
    if(!session){mode='login';showAuth();return}
    authBusy=true;button.disabled=true;
    try{unbox(await client.auth.signOut());notice('Signed out.')}catch(error){notice(errorText(error))}
    finally{authBusy=false;button.disabled=false}
    return;
  }
  if(act==='auth'){authEmail=$('modal').querySelector('input[name="email"]')?.value.trim()||authEmail;mode=value;showAuth();return}
  if(act==='close'){$('dialog').close();return}
  if(act==='basket'){showCart();return}

  if(act==='home'){if(session&&role!=='customer')return;tab='shop';category=allCategories;collection='';query='';$('search').value='';shown=pageSize;render();window.scrollTo(0,0);return}
  if(act==='jump'){
    const heading=$(value);
    if(heading){
      heading.tabIndex=-1;
      heading.focus({preventScroll:true});
      heading.scrollIntoView({block:'center',behavior:'smooth'});
    }
    return;
  }
  if(act==='shop'){goToCatalog();return}
  if(act==='tab'){tab=value;render();if(tab==='orders')reload();return}
  if(act==='collection'){collection=value;category=allCategories;shown=pageSize;renderCatalog();goToCatalog();return}
  if(act==='category'||act==='clear-filters'||act==='clear-search'){
    collection='';
    if(act!=='clear-search')category=act==='category'?value:allCategories;
    if(act!=='category'){query='';$('search').value=''}
    shown=pageSize;
    if(tab!=='shop'){tab='shop';render()}else renderCatalog();
    if(act==='clear-search')$('search').focus();else goToCatalog();
    return;
  }
  if(act==='more'){
    const firstNew=shown;
    shown+=pageSize;renderCatalog();
    const next=$('products').children[firstNew];
    if(next){next.tabIndex=-1;next.focus()}
    return;
  }
  if(act==='refresh'){reload();return}
  if(act==='add'||act==='remove'){
    const product=findProduct(value);
    if(!product)return;
    const qty=cart[value]||0;
    if(act==='add'&&qty>=product.stock)return;
    const next=qty+(act==='add'?1:-1);
    if(next>0)cart[value]=next;else delete cart[value];
    request=null;saveCart();
    const form=$('dialog').querySelector('[data-form="checkout"]');
    const fields=form&&new FormData(form);
    renderBasketButtons();
    const quantities=document.querySelectorAll('[data-quantity="'+product.id+'"]');
    const quantity=button.closest('[data-quantity]');
    quantities.forEach(slot=>{slot.innerHTML=quantityControl(product)});
    if($('dialog').open){
      showCart();
      const replacement=$('dialog').querySelector('[data-form="checkout"]');
      if(fields&&replacement)for(const [name,value] of fields)replacement.elements[name].value=value;
      const control=$('modal').querySelector('[data-act="'+act+'"][data-value="'+product.id+'"]:not(:disabled)')||$('modal').querySelector('button');
      control?.focus();
    }else {
      const control=quantity?.querySelector('[data-act="'+act+'"]:not(:disabled)')||quantity?.querySelector('button:not(:disabled)');
      control?.focus();
      notice(act==='add'?product.name+' added to your basket.':product.name+' removed from your basket.');
    }
    return;
  }
  if(act==='advance'){
    const order=orders.find(o=>String(o.id)===value);
    if(!order)return;
    busy=true;button.disabled=true;
    try{await rpc('advance_order',{p_id:order.id,p_status:order.status});await load();notice('Order updated.')}
    catch(error){await load().catch(()=>{});notice(errorText(error))}
    finally{busy=false;button.disabled=false}
  }
});
document.addEventListener('submit',async event=>{
  const form=event.target;
  const kind=form.dataset.form;
  if(!kind)return;
  event.preventDefault();
  if(busy||authBusy)return;
  busy=true;
  const submit=form.querySelector('button');
  submit.disabled=true;
  try{
    const fields=Object.fromEntries(new FormData(form));
    if(kind==='auth'){await authSubmit(fields);return}
    if(kind==='checkout'){
      const payload={p_cart:cart,p_name:fields.name,p_phone:fields.phone,p_address:fields.address,p_ward:fields.ward};
      const signature=JSON.stringify(payload);
      if(request?.signature!==signature)request={signature,id:crypto.randomUUID()};
      const id=await rpc('place_order',{p_request:request.id,...payload});
      cart={};request=null;saveCart();tab='orders';$('dialog').close();render();notice(orderNo(id)+' placed.');
    }else if(kind==='inventory'){
      await rpc('save_product_pricing',{p_id:Number(form.dataset.id),p_price:Number(fields.price),p_stock:Number(fields.stock),p_regular_price:fields.regular===''?null:Number(fields.regular)});
      notice('Inventory saved.');
    }else if(kind==='fee'){
      await rpc('set_fee',{p_fee:Number(fields.fee)});notice('Delivery fee saved.');
    }else if(kind==='role'){
      await rpc('set_role',{p_id:form.dataset.id,p_role:fields.role});notice('Account role saved.');
    }
    await load();
  }catch(error){
    const message=$('dialog').open&&$('modal-message');
    const messageText=error.code==='invalid_credentials'&&kind==='auth'&&mode==='login'
      ? 'That email and password did not match. Use Show password to check what was entered, or choose Forgot password.'
      : errorText(error);
    if(message)message.textContent=messageText;else notice(messageText);
  }finally{busy=false;submit.disabled=false}
});
$('modal').addEventListener('change',event=>{
  if(event.target.id!=='show-password')return;
  const type=event.target.checked?'text':'password';
  $('modal').querySelectorAll('input[name="password"],input[name="confirm"]').forEach(input=>{input.type=type});
});
$('search').addEventListener('input',event=>{
  query=event.target.value;
  category=allCategories;
  collection='';
  shown=pageSize;
  if(tab!=='shop'){tab='shop';render()}else renderCatalog();
});
$('search').addEventListener('keydown',event=>{
  if(event.key==='Enter')goToCatalog();
});
renderFooter();
render();
if(client){
  client.auth.onAuthStateChange((event,next)=>{setTimeout(()=>updateSession(event,next),0)});
  window.addEventListener('focus',reload);
}



