import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, query, getDocs, addDoc, serverTimestamp, setDoc, doc } from 'firebase/firestore';
import { useSearchParams } from 'react-router-dom';
import { db, auth } from '../lib/firebase';
import { CATEGORIES, INITIAL_MENU } from '../constants';
import { MenuItem, OrderItem } from '../types';
import { formatCurrency, cn } from '../lib/utils';
import { ShoppingBag, ChevronRight, Star, Plus, Minus, CheckCircle2, Utensils, Info } from 'lucide-react';

export default function CustomerMenu() {
  const [searchParams] = useSearchParams();
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [activeCategory, setActiveCategory] = useState('all');
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [isOrdering, setIsOrdering] = useState(false);
  const [orderComplete, setOrderComplete] = useState(false);
  const [user, setUser] = useState(auth.currentUser);
  const [tableNumber] = useState(searchParams.get('table') || Math.floor(Math.random() * 20 + 1).toString());
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [itemExtras, setItemExtras] = useState({
    quantity: 1,
    course: 'Main' as 'Starter' | 'Main' | 'Dessert',
    priority: 'Normal' as 'Normal' | 'Urgent' | 'VIP',
    modifiers: [] as string[],
    note: ''
  });
  const [customerDetails, setCustomerDetails] = useState({
    name: '',
    phone: '',
    location: ''
  });
  const [showCheckoutForm, setShowCheckoutForm] = useState(false);
  const [userCoords, setUserCoords] = useState<{lat: number, lng: number} | null>(null);

  // Gaucho Restaurant Coordinates (Example: Kampala Road)
  const RESTAURANT_COORDS = { lat: 0.3136, lng: 32.5811 };

  // Location logic
  const isOnGround = searchParams.get('location') === 'ground';
  const [isDetectedInRestaurant, setIsDetectedInRestaurant] = useState(isOnGround);
  const isStaff = !!user;

  useEffect(() => {
    if ("geolocation" in navigator && !isOnGround) {
      navigator.geolocation.getCurrentPosition((position) => {
        const { latitude, longitude } = position.coords;
        setUserCoords({ lat: latitude, lng: longitude });
        
        // Simple distance check (Haversine formula or simplified for small distances)
        const R = 6371e3; // metres
        const φ1 = latitude * Math.PI/180;
        const φ2 = RESTAURANT_COORDS.lat * Math.PI/180;
        const Δφ = (RESTAURANT_COORDS.lat - latitude) * Math.PI/180;
        const Δλ = (RESTAURANT_COORDS.lng - longitude) * Math.PI/180;
        const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
                  Math.cos(φ1) * Math.cos(φ2) *
                  Math.sin(Δλ/2) * Math.sin(Δλ/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        const d = R * c; // in metres

        // If within 100 meters, assume in restaurant
        if (d < 100) {
          setIsDetectedInRestaurant(true);
        }
      }, (err) => console.log("Location denied, defaulting to delivery flow."));
    }
  }, [isOnGround]);

  const canPlaceOrder = !isDetectedInRestaurant || isStaff;

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(setUser);
    return () => unsub();
  }, []);

  useEffect(() => {
    const fetchMenu = async () => {
      const q = query(collection(db, 'menu'));
      const snapshot = await getDocs(q);
      
      if (snapshot.empty) {
        const promises = INITIAL_MENU.map(item => 
          setDoc(doc(db, 'menu', item.id), {
            ...item,
            popularityScore: item.popular ? 50 : 0
          })
        );
        await Promise.all(promises);
        setMenuItems(INITIAL_MENU);
      } else {
        const items = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as MenuItem));
        setMenuItems(items);
      }
    };
    fetchMenu();
  }, []);

  const openSelection = (item: MenuItem) => {
    if (!canPlaceOrder) return;
    if (isStaff) {
      setSelectedItem(item);
      setItemExtras({
        quantity: 1,
        course: 'Main',
        priority: 'Normal',
        modifiers: [],
        note: ''
      });
    } else {
      addToCart(item);
    }
  };

  const addToCart = (item: MenuItem | null, extras?: typeof itemExtras) => {
    if (!item) return;
    
    // Calculate extra costs from modifiers and priority
    const modifierCosts = (extras?.modifiers || []).reduce((acc, mod) => {
      const match = mod.match(/\(\+(\d+)k\)/);
      if (match) return acc + parseInt(match[1]) * 1000;
      return acc;
    }, 0);

    let basePrice = item.price + modifierCosts;
    
    // Priority Surcharges
    if (extras?.priority === 'Urgent') basePrice *= 1.2; // 20% surcharge
    if (extras?.priority === 'VIP') basePrice *= 1.5;    // 50% surcharge

    setCart(current => {
      const newItem: OrderItem = {
        menuItemId: item.id,
        name: item.name,
        price: basePrice,
        quantity: extras?.quantity || 1,
        status: 'ok',
        course: extras?.course || 'Main',
        priority: extras?.priority || 'Normal',
        modifiers: extras?.modifiers.join(', ') || '',
        note: extras?.note || '',
        dept: item.dept
      };
      
      // For staff, we might want to keep separate lines for different notes/courses even for same item
      if (isStaff) {
        return [...current, newItem];
      }

      const existing = current.find(i => i.menuItemId === item.id);
      if (existing) {
        return current.map(i => i.menuItemId === item.id ? { ...i, quantity: i.quantity + (extras?.quantity || 1) } : i);
      }
      return [...current, newItem];
    });
    setSelectedItem(null);
  };

  const updateQuantity = (idx: number, delta: number) => {
    setCart(current => current.map((i, index) => {
      if (index === idx) {
        return { ...i, quantity: Math.max(0, i.quantity + delta) };
      }
      return i;
    }).filter(i => i.quantity > 0));
  };

  const cartTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

  const placeOrder = async () => {
    if (cart.length === 0 || !canPlaceOrder) return;
    
    // Validate delivery details
    if (!isDetectedInRestaurant && !isStaff) {
      if (!customerDetails.name || !customerDetails.phone || !customerDetails.location) {
        setShowCheckoutForm(true);
        return;
      }
    }

    setIsOrdering(true);
    const kotNumber = `KOT-${Date.now().toString().slice(-6)}`;
    try {
      await addDoc(collection(db, 'orders'), {
        kotNumber,
        items: cart,
        total: cartTotal,
        status: 'pending',
        tableNumber: isDetectedInRestaurant ? `Table ${tableNumber}` : 'Online/Delivery',
        customerName: customerDetails.name || null,
        phone: customerDetails.phone || null,
        location: customerDetails.location || null,
        createdAt: serverTimestamp(),
        waiterId: user?.uid || null,
        waiterName: user?.displayName || null,
        isOnlineOrder: !isDetectedInRestaurant,
        orderType: isDetectedInRestaurant ? 'Dine-in' : 'Delivery'
      });
      setCart([]);
      setOrderComplete(true);
      setShowCheckoutForm(false);
      setCustomerDetails({ name: '', phone: '', location: '' });
      setTimeout(() => setOrderComplete(false), 5000);
    } catch (error) {
      console.error("Order failed:", error);
    } finally {
      setIsOrdering(false);
    }
  };

  const filteredItems = activeCategory === 'all' 
    ? menuItems 
    : menuItems.filter(item => item.category === activeCategory);

  const toggleModifier = (mod: string) => {
    setItemExtras(prev => ({
      ...prev,
      modifiers: prev.modifiers.includes(mod) 
        ? prev.modifiers.filter(m => m !== mod) 
        : [...prev.modifiers, mod]
    }));
  };

  return (
    <div className="min-h-screen py-12 px-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
      {/* Left Column: Menu */}
      <div className="lg:col-span-8">
        <header className="mb-20">
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center gap-6 mb-6"
          >
            <div className="h-px bg-brand-brass flex-grow opacity-20" />
            <span className="text-xs uppercase tracking-[0.5em] font-black text-brand-brass">Since 2024</span>
            <div className="h-px bg-brand-brass flex-grow opacity-20" />
          </motion.div>
          
          <motion.h1 
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            className="font-sans text-4xl md:text-5xl font-black uppercase tracking-tighter mb-4 text-center leading-none"
          >
            GAUCHO <span className="text-brand-flame drop-shadow-[0_2px_10px_rgba(239,68,68,0.2)]">GRILL</span>
          </motion.h1>
          <div className="flex justify-center flex-col items-center gap-4">
             <p className="text-brand-primary/60 font-serif italic text-base mb-2 text-center">Elite Wood-Fired & Charcoal Grilled Excellence</p>
             {isDetectedInRestaurant && !isStaff ? (
               <div className="flex items-center gap-4 bg-brand-lush/10 px-8 py-4 rounded-3xl border border-brand-lush/30 shadow-lg shadow-brand-lush/5 ring-1 ring-brand-lush/20">
                 <div className="w-3 h-3 bg-brand-lush rounded-full animate-pulse" />
                 <span className="text-sm font-black uppercase tracking-widest text-brand-lush">In-House Gateway &bull; Orders through Steward</span>
               </div>
             ) : (
               <div className="flex items-center gap-4 bg-brand-zest/10 px-8 py-4 rounded-3xl border border-brand-zest/30 shadow-lg shadow-brand-zest/5 ring-1 ring-brand-zest/20">
                  <div className="w-3 h-3 bg-brand-zest rounded-full animate-pulse" />
                  <p className="text-sm font-black uppercase tracking-widest text-brand-zest">
                    {isStaff ? `Steward Authority: Bay ${tableNumber}` : 'Global Online Nexus Enabled'}
                  </p>
               </div>
             )}
          </div>
        </header>

        {/* Categories */}
        <div className="flex gap-2 mb-8 overflow-x-auto pb-4 no-scrollbar snap-x">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={cn(
                "px-5 py-2 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all whitespace-nowrap border snap-center",
                activeCategory === cat.id 
                  ? "bg-brand-primary text-white border-brand-primary shadow-lg shadow-brand-primary/20" 
                  : "bg-white/60 text-brand-primary/40 border-brand-primary/5 hover:border-brand-brass/50 hover:text-brand-brass"
              )}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Menu Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
          <AnimatePresence mode="popLayout">
            {filteredItems.length === 0 ? (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="col-span-full py-20 text-center"
              >
                <p className="font-serif italic text-brand-primary/40 text-xl">The catalogue is currently being curated. Please return momentarily.</p>
              </motion.div>
            ) : filteredItems.map((item, idx) => (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ delay: idx * 0.05 }}
                className="group relative bg-white rounded-[3rem] overflow-hidden luxury-shadow border border-brand-brass/10 border-b-4 border-b-brand-wood/20 hover:border-b-brand-flame transition-all flex flex-col"
              >
                <div className="aspect-[16/10] overflow-hidden relative">
                  <img 
                    src={item.image} 
                    alt={item.name}
                    className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-110"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-brand-primary/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                  
                  {item.popular && (
                    <div className="absolute top-6 left-6 bg-brand-flame text-white px-4 py-2 rounded-xl flex items-center gap-2 shadow-2xl">
                      <Star size={16} className="fill-white" />
                      <span className="text-xs font-black uppercase tracking-tight">Signature Selection</span>
                    </div>
                  )}
                </div>
                
                <div className="p-8 flex flex-col flex-grow">
                  <div className="flex justify-between items-start mb-2">
                    <h3 className="font-sans font-black uppercase tracking-tight text-xl leading-tight group-hover:text-brand-flame transition-colors">{item.name}</h3>
                    <span className="font-sans font-black text-brand-flame text-lg leading-none">{formatCurrency(item.price)}</span>
                  </div>
                  <p className="text-brand-primary/50 text-sm leading-relaxed mb-6 flex-grow font-serif italic">{item.description}</p>
                  
                  <button 
                    onClick={() => openSelection(item)}
                    className="w-full flex items-center justify-between group/btn bg-brand-bg px-5 py-3 rounded-xl hover:bg-brand-flame hover:text-white transition-all border border-brand-brass/10"
                  >
                    <span className="text-[9px] font-black uppercase tracking-[0.2em]">Add to selection</span>
                    <Plus size={16} className="text-brand-brass group-hover:text-white transition-colors" />
                  </button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>

      {/* Right Column: Order Cart */}
      <div className="lg:col-span-4 self-start sticky top-32">
        <div className="glass rounded-[3rem] p-10 luxury-shadow border border-brand-brass/20 flex flex-col min-h-[500px] border-t-8 border-t-brand-wood/30">
          <div className="flex items-center justify-between mb-10 pb-6 border-b border-brand-primary/5">
            <div className="flex items-center gap-3">
              <ShoppingBag className="text-brand-flame" size={20} />
              <h2 className="font-sans text-2xl font-bold uppercase tracking-tighter text-brand-primary">Bill Summary</h2>
            </div>
            <span className="bg-brand-wood/10 text-brand-wood px-3 py-1 rounded-full text-[9px] font-bold uppercase tracking-widest">Table {tableNumber}</span>
          </div>

          <div className="flex-grow space-y-6 overflow-y-auto max-h-[400px] pr-4 custom-scrollbar">
            <AnimatePresence>
              {cart.length === 0 ? (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="h-full flex flex-col items-center justify-center text-center opacity-30 italic py-20"
                >
                  <Utensils size={48} className="mb-6 stroke-[1px] text-brand-wood" />
                  <p className="text-sm">Your slate is clean. <br/>Begin your culinary exploration.</p>
                </motion.div>
              ) : (
                cart.map((item, idx) => (
                  <motion.div 
                    key={idx}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    className="flex flex-col group bg-white/40 p-5 rounded-3xl border border-brand-primary/5 luxury-shadow hover:border-brand-brass/30 transition-all gap-4"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex-grow">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold uppercase tracking-tight text-brand-primary">{item.name}</h4>
                          {item.priority !== 'Normal' && <span className="text-[7px] font-black uppercase bg-brand-flame text-white px-1.5 rounded">{item.priority}</span>}
                        </div>
                        <p className="text-xs text-brand-wood font-medium tracking-wide uppercase opacity-40">{item.course} &bull; {formatCurrency(item.price)}</p>
                      </div>
                      <div className="flex items-center gap-3 bg-brand-bg rounded-full px-4 py-1.5 border border-brand-brass/10">
                        <button onClick={() => updateQuantity(idx, -1)} className="text-brand-primary/40 hover:text-brand-flame transition-colors"><Minus size={14} /></button>
                        <span className="text-base font-bold w-4 text-center">{item.quantity}</span>
                        <button onClick={() => updateQuantity(idx, 1)} className="text-brand-primary/40 hover:text-brand-flame transition-colors"><Plus size={14} /></button>
                      </div>
                    </div>
                    {(item.modifiers || item.note) && (
                      <div className="bg-brand-primary/5 p-3 rounded-xl">
                        {item.modifiers && <p className="text-[9px] font-bold text-brand-wood uppercase leading-tight mb-1">MOD: {item.modifiers}</p>}
                        {item.note && <p className="text-[10px] italic font-serif opacity-60 text-brand-primary leading-snug">Note: {item.note}</p>}
                      </div>
                    )}
                  </motion.div>
                ))
              )}
            </AnimatePresence>
          </div>

          <div className="mt-10 pt-10 border-t-2 border-dashed border-brand-brass/20">
            <div className="flex justify-between items-end mb-10">
              <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-brand-primary/30">Current Bill</span>
              <span className="text-4xl font-sans font-bold text-brand-flame drop-shadow-sm">{formatCurrency(cartTotal)}</span>
            </div>

            <button
              disabled={cart.length === 0 || isOrdering}
              onClick={placeOrder}
              className={cn(
                "w-full p-6 rounded-[2rem] flex items-center justify-center gap-3 font-black uppercase tracking-[0.3em] text-[10px] transition-all",
                cart.length > 0 
                  ? "bg-brand-primary text-white hover:bg-brand-flame hover:shadow-2xl hover:shadow-brand-flame/30 active:scale-[0.98] shadow-xl shadow-brand-primary/20" 
                  : "bg-brand-primary/5 text-brand-primary/20 cursor-not-allowed border border-brand-primary/5"
              )}
            >
              {isOrdering ? "TRANSMITTING..." : isDetectedInRestaurant && !isStaff ? "WAIT FOR STAFF" : "EXECUTE ORDER"}
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>

        {/* Success Modal */}
        <AnimatePresence>
          {orderComplete && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-8 bg-brand-wood text-white p-8 rounded-[2.5rem] flex items-center gap-5 luxury-shadow border border-brand-brass/30"
            >
              <div className="bg-brand-brass/20 p-3 rounded-full text-brand-brass shadow-inner"><CheckCircle2 size={28} /></div>
              <div>
                <h5 className="font-sans font-black uppercase tracking-[0.2em] text-[10px] mb-1">Transmission Success</h5>
                <p className="text-sm font-serif italic text-white/80">Our pitmasters are tending to your order.</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      
      {/* Checkout Details Modal (Online Orders) */}
      <AnimatePresence>
        {showCheckoutForm && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-8 bg-brand-primary/90 backdrop-blur-xl">
             <motion.div 
               initial={{ opacity: 0, y: 30 }}
               animate={{ opacity: 1, y: 0 }}
               exit={{ opacity: 0, scale: 0.9 }}
               className="bg-brand-bg w-full max-w-lg rounded-[4rem] p-12 border border-brand-brass/30 luxury-shadow relative"
             >
                <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-brand-zest text-white px-10 py-4 rounded-full text-sm font-black uppercase tracking-widest shadow-2xl">
                  Delivery Coordination
                </div>
                
                <h3 className="font-sans text-4xl font-black uppercase tracking-tighter text-brand-primary mb-12 text-center">Fulfillment <span className="text-brand-zest">Details</span></h3>
                
                <div className="space-y-8">
                  <div>
                    <label className="text-sm font-black uppercase tracking-widest text-brand-primary/40 ml-6 mb-3 block">Guest Name</label>
                    <input 
                      type="text" 
                      placeholder="e.g. Audrey Kabuusu"
                      className="w-full bg-white p-8 rounded-3xl border border-brand-brass/20 focus:outline-none focus:border-brand-zest font-serif italic text-xl"
                      value={customerDetails.name}
                      onChange={e => setCustomerDetails(p => ({...p, name: e.target.value}))}
                    />
                  </div>
                  <div>
                    <label className="text-sm font-black uppercase tracking-widest text-brand-primary/40 ml-6 mb-3 block">Direct Contact</label>
                    <input 
                      type="tel" 
                      placeholder="+256..."
                      className="w-full bg-white p-8 rounded-3xl border border-brand-brass/20 focus:outline-none focus:border-brand-zest font-mono text-xl"
                      value={customerDetails.phone}
                      onChange={e => setCustomerDetails(p => ({...p, phone: e.target.value}))}
                    />
                  </div>
                  <div>
                    <label className="text-sm font-black uppercase tracking-widest text-brand-primary/40 ml-6 mb-3 block">Delivery Nexus</label>
                    <textarea 
                      placeholder="Street, Plot, Landmark..."
                      className="w-full bg-white p-8 rounded-3xl border border-brand-brass/20 focus:outline-none focus:border-brand-zest font-serif italic text-xl h-40 resize-none"
                      value={customerDetails.location}
                      onChange={e => setCustomerDetails(p => ({...p, location: e.target.value}))}
                    />
                  </div>

                  <div className="flex gap-6 pt-8">
                    <button 
                      onClick={() => setShowCheckoutForm(false)}
                      className="flex-1 px-10 py-6 rounded-[2rem] border border-brand-primary/10 text-xs font-black uppercase tracking-widest text-brand-primary/40 hover:bg-brand-primary/5 transition-all"
                    >
                      Return
                    </button>
                    <button 
                      onClick={placeOrder}
                      disabled={!customerDetails.name || !customerDetails.phone || !customerDetails.location}
                      className="flex-1 bg-brand-zest text-white px-10 py-6 rounded-[2rem] text-sm font-black uppercase tracking-widest shadow-2xl shadow-brand-zest/20 hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-30"
                    >
                      Confirm Order
                    </button>
                  </div>
                </div>
             </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedItem && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-8 bg-brand-primary/80 backdrop-blur-md overflow-y-auto">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-brand-bg w-full max-w-lg rounded-[3rem] p-10 border border-brand-brass/30 luxury-shadow relative overflow-hidden"
            >
              <div className="absolute top-0 left-0 w-full h-2 bg-brand-flame" />
              <div className="mb-8">
                 <h3 className="font-sans text-3xl font-black uppercase tracking-tighter text-brand-primary mb-2">{selectedItem.name}</h3>
                 <p className="text-[10px] font-black uppercase tracking-[0.3em] text-brand-brass">Preparation Customization</p>
              </div>

              <div className="space-y-6">
                {/* Quantity */}
                <div className="flex items-center justify-between p-4 bg-white shadow-inner rounded-xl border border-brand-brass/10">
                   <label className="text-[9px] font-black uppercase tracking-widest text-brand-primary/40">Multiplier</label>
                   <div className="flex items-center gap-4 bg-brand-primary text-white px-4 py-1.5 rounded-lg">
                      <button onClick={() => setItemExtras(p => ({...p, quantity: Math.max(1, p.quantity - 1)}))}><Minus size={14} /></button>
                      <span className="text-lg font-black font-sans w-6 text-center">{itemExtras.quantity}</span>
                      <button onClick={() => setItemExtras(p => ({...p, quantity: p.quantity + 1}))}><Plus size={14} /></button>
                   </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                   {/* Course */}
                   <div className="space-y-2">
                      <label className="text-[9px] font-black uppercase tracking-widest text-brand-primary/40">Course Selection</label>
                      <div className="flex flex-col gap-1.5">
                        {['Starter', 'Main', 'Dessert'].map(c => (
                          <button 
                            key={c}
                            onClick={() => setItemExtras(p => ({...p, course: c as any}))}
                            className={cn(
                              "px-4 py-2 rounded-lg text-[9px] font-black uppercase tracking-widest text-left transition-all border",
                              itemExtras.course === c ? "bg-brand-primary text-white border-brand-primary shadow-md" : "bg-white text-brand-primary/40 border-brand-primary/5"
                            )}
                          >
                            {c}
                          </button>
                        ))}
                      </div>
                   </div>

                   {/* Priority */}
                   <div className="space-y-2">
                      <label className="text-[9px] font-black uppercase tracking-widest text-brand-primary/40">Priority</label>
                      <div className="flex flex-col gap-1.5">
                        {[
                          { id: 'Normal', color: 'bg-brand-wood' },
                          { id: 'Urgent', color: 'bg-brand-flame' },
                          { id: 'VIP', color: 'bg-brand-brass' }
                        ].map(p => (
                          <button 
                            key={p.id}
                            onClick={() => setItemExtras(prev => ({...prev, priority: p.id as any}))}
                            className={cn(
                              "px-4 py-2 rounded-lg text-[9px] font-black uppercase tracking-widest text-left transition-all border",
                              itemExtras.priority === p.id 
                                ? `${p.color} text-white border-transparent shadow-md` 
                                : "bg-white text-brand-primary/40 border-brand-primary/5"
                            )}
                          >
                            {p.id === 'Urgent' ? '🔥 Urgent' : p.id === 'VIP' ? '⭐ VIP' : 'Normal'}
                          </button>
                        ))}
                      </div>
                   </div>
                </div>

                {/* Modifiers */}
                <div className="space-y-2">
                   <label className="text-[9px] font-black uppercase tracking-widest text-brand-primary/40">Modifiers</label>
                   <div className="flex flex-wrap gap-2">
                      {['No Oil', 'Extra Spicy', 'Extra Cheese (+5k)', 'Truffle Oil (+8k)', 'Well Done'].map(mod => (
                        <button 
                          key={mod}
                          onClick={() => toggleModifier(mod)}
                          className={cn(
                            "px-3 py-1.5 rounded-md text-[8px] font-black uppercase tracking-widest border transition-all",
                            itemExtras.modifiers.includes(mod) ? "bg-brand-flame text-white border-brand-flame shadow-md" : "bg-white text-brand-primary/40 border-brand-primary/10"
                          )}
                        >
                          {mod}
                        </button>
                      ))}
                   </div>
                </div>

                {/* Note */}
                <div className="space-y-2">
                   <label className="text-[9px] font-black uppercase tracking-widest text-brand-primary/40">Note</label>
                   <textarea 
                    placeholder="Specific requirements..."
                    className="w-full bg-white p-4 rounded-xl border border-brand-brass/10 focus:outline-none focus:border-brand-flame text-sm font-serif italic text-brand-primary transition-all h-20 resize-none"
                    value={itemExtras.note}
                    onChange={e => setItemExtras(p => ({...p, note: e.target.value}))}
                  />
                </div>

                <div className="flex gap-4 pt-4">
                   <button 
                    onClick={() => setSelectedItem(null)}
                    className="flex-1 bg-white border border-brand-brass/20 text-brand-primary/40 py-4 rounded-xl font-black uppercase tracking-[0.2em] text-[10px] hover:text-brand-flame transition-all"
                  >
                    Abort
                  </button>
                  <button 
                    onClick={() => addToCart(selectedItem, itemExtras)}
                    className="flex-1 bg-brand-primary text-white py-4 rounded-xl font-black uppercase tracking-[0.2em] text-[10px] shadow-lg shadow-brand-primary/20 hover:bg-brand-flame transition-all"
                  >
                    Commit selection
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
