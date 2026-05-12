import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, query, onSnapshot, doc, updateDoc, orderBy } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Order, OrderStatus, OrderItem } from '../types';
import { formatCurrency, cn } from '../lib/utils';
import { User as FirebaseUser } from 'firebase/auth';
import { Clock, CheckCircle, ChefHat, AlertCircle, Trash2, Bell, Utensils, Info, Coffee } from 'lucide-react';
import { Link } from 'react-router-dom';

type StaffView = 'waiter' | 'kitchen' | 'owner';

export default function StaffHub({ user }: { user: FirebaseUser | null }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<StaffView>('waiter');
  const [kitchenDept, setKitchenDept] = useState<'ALL' | 'Kitchen' | 'Grill' | 'Bar'>('ALL');

  useEffect(() => {
    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const newOrders = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Order));
      setOrders(newOrders);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const updateOrderStatus = async (id: string, status: OrderStatus, kitchenNotes?: string) => {
    try {
      await updateDoc(doc(db, 'orders', id), { 
        status,
        updatedAt: new Date(),
        ...(kitchenNotes !== undefined && { kitchenNotes }),
        lastEdit: new Date()
      });
    } catch (error) {
      console.error("Update failed:", error);
    }
  };

  const markItemStatus = async (orderId: string, itemIdx: number, itemStatus: 'ok' | 'missing') => {
    const order = orders.find(o => o.id === orderId);
    if (!order) return;
    
    const newItems = [...order.items];
    newItems[itemIdx] = { ...newItems[itemIdx], status: itemStatus };
    
    try {
      await updateDoc(doc(db, 'orders', orderId), { 
        items: newItems,
        status: itemStatus === 'missing' ? 'issue' : order.status,
        updatedAt: new Date(),
        lastEdit: new Date()
      });
    } catch (error) {
       console.error("Item update failed:", error);
    }
  };

  if (!user) {
    return (
      <div className="h-[70vh] flex flex-col items-center justify-center text-center p-12 bg-white/40 rounded-[4rem] backdrop-blur-xl border border-brand-brass/20 luxury-shadow">
        <div className="w-20 h-20 bg-brand-bg rounded-full flex items-center justify-center mb-8 border border-brand-brass/30 shadow-inner">
          <AlertCircle size={40} className="text-brand-flame stroke-[1.5px]" />
        </div>
        <h2 className="font-sans text-4xl font-black uppercase tracking-tighter mb-4">Command <span className="text-brand-flame">Reserved</span></h2>
        <p className="text-brand-primary/60 max-w-sm font-serif italic mb-8 leading-relaxed">This terminal is restricted to the Gaucho Grill staff. Authenticate to enter the operational pit.</p>
        <Link to="/" className="text-xs font-bold uppercase tracking-widest text-brand-flame hover:underline">Back to Menu</Link>
      </div>
    );
  }

  const statusIcons: Record<OrderStatus, any> = {
    pending: { icon: Clock, color: 'text-amber-600', label: 'In Queue' },
    preparing: { icon: ChefHat, color: 'text-brand-wood', label: 'On Grill' },
    ready: { icon: Bell, color: 'text-brand-flame animate-bounce', label: 'PASSED' },
    served: { icon: CheckCircle, color: 'text-green-600', label: 'Served' },
    completed: { icon: Info, color: 'text-brand-primary/40', label: 'Settled' },
    cancelled: { icon: Trash2, color: 'text-brand-primary/30', label: 'Cancelled' },
    issue: { icon: AlertCircle, color: 'text-red-500 animate-pulse', label: 'ATTENTION: ISSUE' },
  };

  const getNextStatus = (current: OrderStatus, type?: string): OrderStatus | null => {
    if (current === 'pending') return 'preparing';
    if (current === 'preparing') return 'ready';
    if (current === 'ready') return 'served';
    if (current === 'served') return 'completed';
    return null;
  };

  return (
    <div className="space-y-12">
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-10">
        <div>
          <div className="flex items-center gap-3 mb-4">
             <div className="w-2 h-2 rounded-full bg-brand-flame animate-pulse shadow-[0_0_10px_rgba(185,28,28,0.5)]" />
             <span className="text-[10px] font-bold uppercase tracking-[0.4em] text-brand-brass">Command Real-Time</span>
          </div>
          <h1 className="font-sans text-6xl font-black uppercase tracking-tighter mb-4">Operational <span className="text-brand-flame">Hub</span></h1>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-primary/40 leading-relaxed max-w-sm">Synchronizing {orders.length} active transmissions</p>
        </div>
        
        <div className="flex bg-white/40 backdrop-blur-xl p-2 rounded-full border border-brand-brass/20 luxury-shadow self-start">
          {(['waiter', 'kitchen', 'owner'] as StaffView[]).map((view) => (
            <button
              key={view}
              onClick={() => setActiveView(view)}
              className={cn(
                "px-8 py-3 rounded-full text-[10px] font-bold uppercase tracking-[0.2em] transition-all",
                activeView === view ? "bg-brand-primary text-white" : "text-brand-primary/40 hover:text-brand-flame"
              )}
            >
              {view}
            </button>
          ))}
        </div>
      </header>

      {activeView === 'waiter' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-12 flex justify-between items-center mb-6">
             <h2 className="font-sans text-2xl font-black uppercase tracking-tighter">The <span className="text-brand-flame">Floor</span></h2>
             <Link 
               to="/?location=ground" 
               className="bg-brand-flame text-white px-8 py-3 rounded-2xl text-[10px] font-bold uppercase tracking-widest shadow-xl shadow-brand-flame/20 active:scale-95 transition-all"
             >
               + New Table Order
             </Link>
          </div>
          
          <div className="lg:col-span-12 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
            {orders.filter(o => o.status !== 'completed' && o.status !== 'cancelled').map((order) => {
              const info = statusIcons[order.status];
              const hasIssue = order.status === 'issue';
              const isReady = order.status === 'ready';

              return (
                <motion.div
                  key={order.id}
                  layout
                  className={cn(
                    "bg-white rounded-[3rem] p-10 luxury-shadow border border-brand-brass/10 flex flex-col transition-all border-b-8 shadow-2xl shadow-brand-primary/5",
                    hasIssue ? "border-b-red-500 ring-2 ring-red-500/20" : isReady ? "border-b-brand-flame ring-4 ring-brand-flame/10" : "border-b-brand-wood/10"
                  )}
                >
                  <div className="flex justify-between items-start mb-8">
                     <div>
                       <span className="bg-brand-bg px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border border-brand-brass/10">{order.tableNumber}</span>
                       <p className="text-[8px] font-black uppercase tracking-widest text-brand-primary/30 mt-2">{order.kotNumber}</p>
                     </div>
                     <div className={cn("flex flex-col items-end gap-1 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-tighter", info.color)}>
                        <div className="flex items-center gap-1">
                          <info.icon size={12} strokeWidth={3} />
                          {info.label}
                        </div>
                        {order.orderType !== 'Dine-in' && <span className="bg-brand-flame text-white px-2 py-0.5 rounded text-[8px]">{order.orderType}</span>}
                     </div>
                  </div>

                  <div className="space-y-4 mb-8">
                    {order.items.map((item, i) => (
                      <div key={i} className={cn("flex flex-col text-sm border-l-2 pl-3 py-1", item.status === 'missing' ? "border-red-500 bg-red-50/30" : "border-brand-brass/20")}>
                        <div className="flex justify-between items-center">
                          <span className={cn("font-bold tracking-tight", item.status === 'missing' ? "text-red-400 line-through" : "text-brand-primary/80")}>
                            {item.quantity}x {item.name}
                          </span>
                          {item.priority === 'VIP' && <span className="text-[8px] bg-brand-brass text-brand-primary px-2 rounded-full font-black">VIP</span>}
                          {item.priority === 'Urgent' && <span className="text-[8px] bg-brand-flame text-white px-2 rounded-full font-black">URGENT</span>}
                        </div>
                        <div className="flex gap-2 text-[9px] opacity-40 font-bold uppercase tracking-widest">
                          <span>{item.course}</span>
                          &bull;
                          <span>{item.dept}</span>
                        </div>
                        {item.modifiers && <p className="text-[10px] italic text-brand-wood font-medium">MOD: {item.modifiers}</p>}
                        {item.note && <p className="text-[11px] italic font-serif opacity-60">Note: {item.note}</p>}
                      </div>
                    ))}
                  </div>

                  <div className="mt-auto pt-6 border-t border-brand-primary/5 space-y-3">
                    {isReady && (
                      <button 
                        onClick={() => updateOrderStatus(order.id, 'completed')}
                        className="w-full bg-green-600 text-white py-4 rounded-2xl text-[10px] font-bold uppercase tracking-widest hover:bg-green-700 transition-all shadow-xl shadow-green-600/20"
                      >
                        Confirm Served & Settle
                      </button>
                    )}
                    {(hasIssue || order.status === 'ready') && (
                      <button 
                        onClick={() => updateOrderStatus(order.id, 'preparing')}
                        className="w-full bg-brand-primary text-white py-4 rounded-2xl text-[10px] font-bold uppercase tracking-widest hover:bg-brand-wood transition-all"
                      >
                        Return to Prep
                      </button>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      )}

      {activeView === 'kitchen' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-12 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
             <div>
               <h2 className="font-sans text-2xl font-black uppercase tracking-tighter">The <span className="text-brand-flame">Pit</span></h2>
               <p className="text-[10px] font-bold uppercase tracking-widest text-brand-primary/30">Active Fire Coordination</p>
             </div>
             
             <div className="flex bg-white/40 p-1.5 rounded-2xl border border-brand-brass/10">
               {(['ALL', 'Kitchen', 'Grill', 'Bar'] as const).map((dept) => (
                 <button
                   key={dept}
                   onClick={() => setKitchenDept(dept)}
                   className={cn(
                     "px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all",
                     kitchenDept === dept ? "bg-brand-primary text-white" : "text-brand-primary/40 hover:text-brand-flame"
                   )}
                 >
                   {dept}
                 </button>
               ))}
             </div>
          </div>

          <div className="lg:col-span-12 grid grid-cols-1 md:grid-cols-2 gap-8">
            {orders.filter(o => o.status === 'pending' || o.status === 'preparing' || o.status === 'issue' || o.status === 'ready').map((order) => {
              const deptFilteredItems = order.items.filter(i => kitchenDept === 'ALL' || i.dept === kitchenDept);
              if (deptFilteredItems.length === 0) return null;

              const nextStatus = getNextStatus(order.status);
              const isUpdated = order.lastEdit && (Date.now() - (order.lastEdit.seconds * 1000) < 10000);

              return (
                <motion.div 
                  key={order.id}
                  layout
                  className={cn(
                    "bg-white rounded-[4rem] p-12 luxury-shadow border flex flex-col md:flex-row gap-10 transition-all",
                    isUpdated ? "border-brand-brass bg-brand-bg shadow-brand-brass/20 ring-4 ring-brand-brass/10" : "border-brand-brass/10"
                  )}
                >
                  <div className="md:w-1/3">
                    <div className="flex flex-col gap-4">
                      <div className="flex justify-between items-center">
                        <span className="text-4xl font-sans font-black text-brand-flame">{order.tableNumber}</span>
                        <span className="bg-brand-primary text-white px-2 py-0.5 rounded-md text-[8px] font-black uppercase">{order.orderType}</span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[9px] font-black uppercase tracking-[0.2em]">{order.kotNumber}</span>
                        <span className="text-[9px] font-black uppercase tracking-widest opacity-30">{new Date(order.createdAt?.seconds * 1000).toLocaleTimeString()}</span>
                      </div>
                      <div className="h-px bg-brand-brass/20 my-2" />
                      
                      {nextStatus && (
                        <button 
                          onClick={() => updateOrderStatus(order.id, nextStatus)}
                          className={cn(
                            "py-4 rounded-2xl text-[10px] font-bold uppercase tracking-widest transition-all shadow-xl active:scale-95",
                            nextStatus === 'preparing' ? "bg-brand-primary text-white hover:bg-brand-wood shadow-brand-primary/20" : 
                            nextStatus === 'ready' ? "bg-brand-flame text-white hover:bg-brand-ember shadow-brand-flame/20 animate-pulse" :
                            "bg-green-600 text-white shadow-green-600/20"
                          )}
                        >
                          {nextStatus === 'preparing' ? 'Ignite Prep' : nextStatus === 'ready' ? 'Move to Pass' : `Set to ${nextStatus}`}
                        </button>
                      )}
                      
                      <button 
                        onClick={() => updateOrderStatus(order.id, 'cancelled')}
                        className="text-[9px] font-black uppercase tracking-widest text-brand-primary/20 hover:text-red-500 transition-colors mt-2"
                      >
                        Extinguish Order
                      </button>
                    </div>
                  </div>

                  <div className="md:w-2/3 flex flex-col border-l border-brand-primary/5 md:pl-10">
                    <div className="flex justify-between items-center mb-6">
                      <h4 className="text-[10px] font-black uppercase tracking-widest text-brand-primary/20">Kitchen Ticket</h4>
                      <div className="flex gap-2">
                        {order.status === 'issue' && <AlertCircle size={14} className="text-red-500 animate-pulse" />}
                        <span className={cn("text-[9px] font-black uppercase tracking-widest", order.status === 'preparing' ? 'text-brand-wood' : 'text-brand-primary')}>{order.status}</span>
                      </div>
                    </div>

                    <div className="space-y-4 mb-8 flex-grow">
                      {deptFilteredItems.map((item, idx) => (
                        <div key={idx} className="flex flex-col bg-brand-bg/50 p-5 rounded-2xl border border-brand-brass/10 relative overflow-hidden">
                          <div className={cn("absolute top-0 left-0 w-1 h-full", item.priority === 'VIP' ? 'bg-brand-brass' : item.priority === 'Urgent' ? 'bg-brand-flame' : 'bg-transparent')} />
                          
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <span className="text-lg font-black text-brand-flame">x{item.quantity}</span>
                              <div className="flex flex-col">
                                <span className={cn("text-xs font-black uppercase tracking-tight", item.status === 'missing' ? "line-through opacity-30" : "text-brand-primary text-sm")}>{item.name}</span>
                                <div className="flex gap-2 items-center text-[8px] font-black uppercase tracking-widest opacity-40">
                                  <span>{item.course}</span>
                                  <span>{item.priority}</span>
                                </div>
                              </div>
                            </div>
                            <button 
                              onClick={() => markItemStatus(order.id, idx, item.status === 'missing' ? 'ok' : 'missing')}
                              className={cn(
                                "p-2 rounded-xl transition-all",
                                item.status === 'missing' ? "bg-red-500 text-white shadow-lg shadow-red-500/30" : "bg-white text-brand-primary/10 hover:text-red-500 hover:bg-red-50"
                              )}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                          
                          {item.modifiers && <p className="text-[10px] font-black text-brand-wood uppercase tracking-widest mt-2 bg-brand-brass/10 px-2 py-0.5 rounded inline-block self-start">MOD: {item.modifiers}</p>}
                          {item.note && <p className="text-[11px] font-serif italic text-brand-primary/60 mt-2 bg-white/40 p-2 rounded-lg border border-brand-brass/5">Note: {item.note}</p>}
                        </div>
                      ))}
                    </div>

                    <div className="relative group">
                       <Coffee size={14} className="absolute left-4 top-4 text-brand-brass opacity-40" />
                       <textarea 
                        placeholder="Communication for Floor Staff..."
                        className="w-full bg-brand-bg/30 pl-10 pt-4 pr-4 pb-4 rounded-2xl text-xs font-serif italic border border-brand-brass/10 focus:outline-none focus:border-brand-brass transition-all"
                        onBlur={(e) => updateDoc(doc(db, 'orders', order.id), { kitchenNotes: e.target.value })}
                        defaultValue={order.kitchenNotes}
                      />
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      )}

      {activeView === 'owner' && (
        <div className="space-y-12">
           <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
             {[
               { label: 'Settled Sales', value: formatCurrency(orders.filter(o => o.status === 'completed').reduce((s, o) => s + o.total, 0)), color: 'text-brand-flame' },
               { label: 'Transmission Volume', value: orders.length, color: 'text-brand-wood' },
               { label: 'VIP Engagement', value: orders.filter(o => o.items.some(i => i.priority === 'VIP')).length, color: 'text-brand-brass' },
               { label: 'Cancellations', value: orders.filter(o => o.status === 'cancelled').length, color: 'text-red-500' },
             ].map((stat, i) => (
               <div key={i} className="bg-white/40 p-8 rounded-[3rem] border border-brand-brass/20 luxury-shadow">
                 <p className="text-[9px] font-black text-brand-primary/30 uppercase tracking-[0.3em] mb-3">{stat.label}</p>
                 <p className={cn("text-3xl font-sans font-black tracking-tighter", stat.color)}>{stat.value}</p>
               </div>
             ))}
           </div>

           <div className="bg-white/40 p-12 rounded-[4rem] border border-brand-brass/20 luxury-shadow border-l-[16px] border-l-brand-wood/10">
              <h2 className="font-sans text-2xl font-black uppercase tracking-tighter mb-8">Synchronized <span className="text-brand-flame">Logs</span></h2>
              <div className="space-y-4">
                {orders.slice(0, 15).map((o) => {
                  const statusInfo = statusIcons[o.status];
                  return (
                    <div key={o.id} className="flex items-center justify-between p-6 bg-white/60 rounded-3xl border border-brand-brass/10 hover:border-brand-flame/30 transition-all group">
                      <div className="flex gap-10 items-center">
                        <div className="flex flex-col">
                          <span className="text-xl font-black font-sans text-brand-primary group-hover:text-brand-flame transition-colors">{o.tableNumber}</span>
                          <span className="text-[8px] font-black opacity-30">{o.kotNumber}</span>
                        </div>
                        <div className="flex flex-col border-l border-brand-primary/10 pl-10">
                          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-brand-primary/40">{o.isOnlineOrder ? 'Global Direct' : `Waitstaff: ${o.waiterName || 'Anonymous'}`}</span>
                          <span className="text-xs font-bold font-mono">{formatCurrency(o.total)} &bull; {o.items.length} Units</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-6">
                        <div className="text-right hidden md:block">
                           <p className="text-[8px] font-black uppercase opacity-30">{o.orderType}</p>
                           <p className="text-[10px] font-serif italic text-brand-wood">{new Date(o.createdAt?.seconds * 1000).toLocaleString()}</p>
                        </div>
                        <div className={cn("px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border border-current bg-current bg-opacity-5", statusInfo.color)}>
                          {statusInfo.label}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
           </div>
        </div>
      )}
    </div>
  );
}
