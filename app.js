
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const client = url && key ? createClient(url, key) : null;
const statuses = ['Placed','Picking','Ready for pickup','Out for delivery','Delivered'];
const categories = ['All groceries','Produce','Dairy & eggs','Pantry','Drinks'];
const wards = ['Henveiru','Galolhu','Machchangolhi','Maafannu'];
const roles = ['customer','picker','driver','admin','superadmin'];
let session = null, role = null, products = [], orders = [], team = [], fee = 0;
let tab = 'shop', category = categories[0], query = '', mode = 'login', cart = {}, request = null;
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
  products=unbox(catalog);fee=unbox(settings).fee;role=nextRole;orders=nextOrders;team=nextTeam;loading=false;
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
function productCards(){
  const matches=products.filter(p=>(category===categories[0]||category===p.category)&&p.name.toLowerCase().includes(query.toLowerCase()));
  return matches.length?matches.map(p=>'<article class="card"><div class="art" aria-hidden="true">'+safe(p.icon)+'</div><h3>'+safe(p.name)+'</h3><small>'+safe(p.unit)+'</small><div class="price"><strong>'+money(p.price)+'</strong><button type="button" data-act="add" data-value="'+p.id+'" aria-label="Add '+safe(p.name)+'" '+(p.stock<=(cart[p.id]||0)?'disabled':'')+'>'+(p.stock===0?'Sold out':'+')+'</button></div></article>').join(''):'<p class="muted">'+(products.length?'No groceries match your search.':'Groceries will appear here once the catalog loads.')+'</p>';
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
function inventory(){
  return '<h2>Inventory</h2><div class="panel">'+products.map(p=>'<form class="editor line" data-form="inventory" data-id="'+p.id+'"><strong>'+safe(p.name)+'</strong><label>Price (MVR)<input name="price" type="number" min="0.01" max="9999999.99" step="0.01" required value="'+p.price+'"></label><label>Stock<input name="stock" type="number" min="0" max="2147483647" step="1" required value="'+p.stock+'"></label><button>Save</button></form>').join('')+'</div>';
}
function render(){
  const shopper=!session||role==='customer';
  $('account').textContent=session?'Sign out':'Sign in';
  $('access').textContent=session?(role?title(role):'Account'):'';
  $('bag').hidden=!shopper;
  $('bag').textContent='Basket · '+count();
  if(!client){$('view').innerHTML='<div class="panel">Connect Supabase to open the store. See the deployment instructions in the project README.</div>';return}
  if(loading){$('view').innerHTML='<p>Loading your account…</p>';return}
  if(shopper){
    $('view').innerHTML='<nav class="tabs" aria-label="Customer navigation">'+btn('Shop','tab','shop',tab==='shop'?'selected':'')+(session?btn('My orders','tab','orders',tab==='orders'?'selected':''):'')+'</nav>'+
      (tab==='orders'?'<div class="row"><h1>My orders</h1><div class="spacer"></div>'+btn('Refresh','refresh')+'</div>'+queue():
      '<section class="hero"><div><div class="tag">Grocery delivery in Malé</div><h1>Fresh picks.<br>At your door.</h1><p>Daily essentials delivered across Malé.</p>'+btn('Shop groceries','shop')+'</div></section><section id="groceries"><div class="row cataloghead"><h2>Shop groceries</h2><input id="search" aria-label="Search groceries" placeholder="Search groceries" value="'+safe(query)+'"></div><nav class="tabs" aria-label="Categories">'+categories.map(c=>btn(c,'category',c,c===category?'selected':'')).join('')+'</nav><div class="grid" id="products">'+productCards()+'</div></section>');
    if($('search'))$('search').oninput=e=>{query=e.target.value;$('products').innerHTML=productCards()};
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
function showAuth(){
  if(!client){notice('Supabase is not configured.');return}
  const names={login:'Sign in',register:'Create account',reset:'Reset password',recover:'Choose a new password'};
  const email=mode==='recover'?'':'<label>Email<input name="email" type="email" required autocomplete="email"></label>';
  const password=mode==='reset'?'':'<label>Password<input name="password" type="password" required minlength="'+(mode==='login'?1:8)+'" autocomplete="'+(mode==='login'?'current-password':'new-password')+'"></label>';
  modal(names[mode],'<form data-form="auth">'+email+password+'<button class="primary">'+(mode==='reset'?'Email reset link':names[mode])+'</button></form>'+
    (mode==='login'?'<div class="tabs">'+btn('Create account','auth','register')+btn('Forgot password','auth','reset')+'</div>':mode!=='recover'?'<p>'+btn('Back to sign in','auth','login')+'</p>':''));
}
function showCart(){
  const lines=Object.entries(cart).map(([id,qty])=>({p:findProduct(id),qty})).filter(item=>item.p);
  const total=lines.reduce((sum,{p,qty})=>sum+p.price*qty,Number(fee));
  modal('Your basket',!lines.length?'<p>Your basket is empty.</p>':
    lines.map(({p,qty})=>'<div class="row line"><strong>'+safe(p.name)+'</strong><span class="spacer"></span><button type="button" data-act="remove" data-value="'+p.id+'" aria-label="Remove one '+safe(p.name)+'">−</button>'+qty+'<button type="button" data-act="add" data-value="'+p.id+'" aria-label="Add one '+safe(p.name)+'" '+(qty>=p.stock?'disabled':'')+'>+</button></div>').join('')+
    '<p>Delivery '+money(fee)+'</p><p><strong>Total '+money(total)+'</strong></p>'+
    (!session?btn('Sign in to check out','auth','login','primary'):
    '<form data-form="checkout"><label>Name<input name="name" required maxlength="80" autocomplete="name"></label><label>Phone<input name="phone" type="tel" required minlength="7" maxlength="20" autocomplete="tel"></label><label>Ward<select name="ward">'+options(wards,wards[0])+'</select></label><label>Building, street and flat<input name="address" required maxlength="160" autocomplete="street-address"></label><p class="muted">Cash on delivery</p><button class="primary">Place order</button></form>'));
}
async function authSubmit(fields){
  const email=fields.email?.trim(), password=fields.password;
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
    unbox(await client.auth.updateUser({password}));mode='login';$('dialog').close();notice('Password updated.');
  }
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-act]');
  if(!button||busy||authBusy)return;
  const {act,value}=button.dataset;
  notice('');
  if(act==='account'){
    if(!session){mode='login';showAuth();return}
    authBusy=true;button.disabled=true;
    try{unbox(await client.auth.signOut());notice('Signed out.')}catch(error){notice(errorText(error))}
    finally{authBusy=false;button.disabled=false}
    return;
  }
  if(act==='auth'){mode=value;showAuth();return}
  if(act==='close'){$('dialog').close();return}
  if(act==='basket'){showCart();return}
  if(act==='shop'){$('groceries').scrollIntoView({behavior:'smooth'});return}
  if(act==='tab'){tab=value;render();if(tab==='orders')reload();return}
  if(act==='category'){category=value;render();return}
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
    render();
    if($('dialog').open){
      showCart();
      const replacement=$('dialog').querySelector('[data-form="checkout"]');
      if(fields&&replacement)for(const [name,value] of fields)replacement.elements[name].value=value;
    }else notice(product.name+' added to your basket.');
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
      await rpc('update_inventory',{p_id:Number(form.dataset.id),p_price:Number(fields.price),p_stock:Number(fields.stock)});
      notice('Inventory saved.');
    }else if(kind==='fee'){
      await rpc('set_fee',{p_fee:Number(fields.fee)});notice('Delivery fee saved.');
    }else if(kind==='role'){
      await rpc('set_role',{p_id:form.dataset.id,p_role:fields.role});notice('Account role saved.');
    }
    await load();
  }catch(error){
    const message=$('dialog').open&&$('modal-message');
    if(message)message.textContent=errorText(error);else notice(errorText(error));
  }finally{busy=false;submit.disabled=false}
});
render();
if(client){
  client.auth.onAuthStateChange((event,next)=>{setTimeout(()=>updateSession(event,next),0)});
  window.addEventListener('focus',reload);
}

