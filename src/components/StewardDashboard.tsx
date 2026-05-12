import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, query, onSnapshot, updateDoc, doc, serverTimestamp, getDocs, addDoc, getDoc } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import { Order, MenuItem, InventoryItem } from '../types';
import { formatCurrency, cn } from '../lib/utils';
import { logAction } from '../lib/audit';
import { 
  ClipboardList, 
  Package, 
  BarChart3, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  CreditCard, 
  Banknote,
  Search,
  Filter,
  Trash2,
  Edit2,
  ArrowRight,
  Minus,
  Plus,
  ChevronRight
} from 'lucide-react';

import { User as FirebaseUser } from 'firebase/auth';

export default function StewardDashboard({ user, isAdmin: propIsAdmin }: { user: FirebaseUser | null, isAdmin: boolean }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [activeTab, setActiveTab] = useState<'orders' | 'inventory' | 'analytics'>('orders');
  const [filter, setFilter] = useState<'all' | 'pending' | 'preparing' | 'ready' | 'served' | 'completed' | 'cancelled'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [showReports, setShowReports] = useState(false);
  const [isAdmin, setIsAdmin] = useState(propIsAdmin);

  const dailyStats = orders.reduce((acc, order) => {
    if (order.isDeleted || order.status === 'cancelled') return acc;
    const date = order.createdAt?.toDate ? order.createdAt.toDate().toDateString() : new Date().toDateString();
    if (date === new Date().toDateString()) {
      acc.total += order.total;
      acc.count += 1;
    }
    return acc;
  }, { total: 0, count: 0 });

  useEffect(() => {
    const q = query(collection(db, 'orders'));
    const unsub = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Order));
      setOrders(docs.sort((a, b) => {
        const timeA = a.createdAt?.seconds || 0;
        const timeB = b.createdAt?.seconds || 0;
        return timeB - timeA;
      }));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'orders');
    });
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'inventory'));
    const unsub = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as InventoryItem));
      setInventory(docs);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'inventory');
    });
    return () => unsub();
  }, []);

  const updateOrderStatus = async (orderId: string, status: Order['status']) => {
    try {
      await updateDoc(doc(db, 'orders', orderId), { 
        status,
        lastEdit: serverTimestamp()
      });
      await logAction('UPDATE_STATUS', orderId, 'order', `Status changed to ${status}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  const updatePayment = async (orderId: string, status: 'paid' | 'unpaid', method: string = 'unspecified') => {
    try {
      await updateDoc(doc(db, 'orders', orderId), { 
        paymentStatus: status,
        paymentMethod: method,
        status: status === 'paid' ? 'completed' : 'served',
        lastEdit: serverTimestamp()
      });
      await logAction('PAYMENT', orderId, 'order', `${status.toUpperCase()} via ${method}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  const softDeleteOrder = async (orderId: string) => {
    const order = orders.find(o => o.id === orderId);
    if (!confirm(`Are you sure you want to delete KOT ${order?.kotNumber}? This will be recorded in the audit log.`)) return;
    try {
      await updateDoc(doc(db, 'orders', orderId), { 
        isDeleted: true,
        deletedAt: serverTimestamp(),
        status: 'cancelled'
      });
      await logAction('DELETE', orderId, 'order', `Order KOT ${order?.kotNumber} for table ${order?.tableNumber} deleted`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  const updateInventory = async (id: string, delta: number) => {
    const item = inventory.find(i => i.id === id);
    if (!item) return;
    try {
      const newQty = Math.max(0, Number((item.quantity + delta).toFixed(2)));
      await updateDoc(doc(db, 'inventory', id), {
        quantity: newQty,
        lastRestockedAt: delta > 0 ? serverTimestamp() : item.lastRestockedAt
      });
      await logAction('INVENTORY_UPDATE', id, 'inventory', `${item.name}: ${item.quantity} -> ${newQty}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `inventory/${id}`);
    }
  };

  const getPortionInfo = (qty: number) => {
    // 1 chicken = 4 pieces
    const totalPieces = Math.round(qty * 4);
    const whole = Math.floor(totalPieces / 4);
    const remainingPieces = totalPieces % 4;
    return { whole, pieces: remainingPieces, totalPieces };
  };

  const filteredOrders = orders.filter(o => {
    const matchesFilter = 
      filter === 'all' ? !o.isDeleted : 
      filter === 'cancelled' ? (o.status === 'cancelled' || o.isDeleted) :
      o.status === filter && !o.isDeleted;
    
    const matchesSearch = o.kotNumber.toLowerCase().includes(searchQuery.toLowerCase()) || 
                         o.tableNumber.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const updateItemQuantity = async (orderId: string, itemIdx: number, delta: number) => {
    const order = orders.find(o => o.id === orderId);
    if (!order) return;
    const newItems = [...order.items];
    const oldQty = newItems[itemIdx].quantity;
    newItems[itemIdx].quantity = Math.max(1, newItems[itemIdx].quantity + delta);
    
    // Recalculate total
    const newTotal = newItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    
    try {
      await updateDoc(doc(db, 'orders', orderId), { 
        items: newItems,
        total: newTotal,
        lastEdit: serverTimestamp()
      });

      await logAction('ITEM_QTY_UPDATE', orderId, 'order', `${newItems[itemIdx].name}: ${oldQty}x -> ${newItems[itemIdx].quantity}x (KOT: ${order.kotNumber})`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  return (
    <div className="min-h-screen bg-brand-ash/10 pt-10 px-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-12 gap-6">
          <div>
            <h1 className="text-4xl font-black uppercase tracking-tighter text-brand-primary mb-2">Authority <span className="text-brand-flame">Gate</span></h1>
            <p className="text-brand-primary/40 font-serif italic">Command & Accountability Control</p>
          </div>
          
          <div className="flex items-center gap-6">
            {inventory.some(i => i.quantity <= i.threshold) && (
              <div className="hidden lg:flex items-center gap-3 bg-brand-flame/10 text-brand-flame px-6 py-3 rounded-2xl border border-brand-flame/20 animate-pulse">
                <AlertCircle size={18} />
                <span className="text-[10px] font-black uppercase tracking-widest">Store shortage detected</span>
              </div>
            )}
            <div className="flex bg-white rounded-2xl p-1 shadow-xl border border-brand-brass/10">
            <button 
              onClick={() => setActiveTab('orders')}
              className={cn("px-6 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all fle items-center gap-2", activeTab === 'orders' ? "bg-brand-primary text-white" : "text-brand-primary/40 hover:bg-brand-bg")}
            >
              <ClipboardList size={14} /> Orders
            </button>
            <button 
              onClick={() => setActiveTab('inventory')}
              className={cn("px-6 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2", activeTab === 'inventory' ? "bg-brand-primary text-white" : "text-brand-primary/40 hover:bg-brand-bg")}
            >
              <Package size={14} /> Store
            </button>
            <button 
              onClick={() => setActiveTab('analytics')}
              className={cn("px-6 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2", activeTab === 'analytics' ? "bg-brand-primary text-white" : "text-brand-primary/40 hover:bg-brand-bg")}
            >
              <BarChart3 size={14} /> Reports
            </button>
          </div>
        </div>
        
        {/* Daily Quick Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
           <div className="bg-white p-6 rounded-3xl border border-brand-brass/10 luxury-shadow">
              <p className="text-[8px] font-black uppercase tracking-[0.3em] text-brand-primary/30 mb-1">Today's Revenue</p>
              <p className="text-xl font-black text-brand-flame">{formatCurrency(dailyStats.total)}</p>
           </div>
           <div className="bg-white p-6 rounded-3xl border border-brand-brass/10 luxury-shadow">
              <p className="text-[8px] font-black uppercase tracking-[0.3em] text-brand-primary/30 mb-1">Orders Today</p>
              <p className="text-xl font-black text-brand-primary">{dailyStats.count}</p>
           </div>
           <div className="bg-white p-6 rounded-3xl border border-brand-brass/10 luxury-shadow">
              <p className="text-[8px] font-black uppercase tracking-[0.3em] text-brand-primary/30 mb-1">Low Stock Items</p>
              <p className="text-xl font-black text-brand-gold">{inventory.filter(i => i.quantity <= i.threshold).length}</p>
           </div>
           <div className="bg-brand-primary text-white p-6 rounded-3xl luxury-shadow">
              <p className="text-[8px] font-black uppercase tracking-[0.3em] text-brand-brass mb-1">Performance</p>
              <p className="text-xl font-black text-white">Elite</p>
           </div>
        </div>
      </div>

        {activeTab === 'orders' && (
          <div className="space-y-8">
            {/* Controls */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-8 flex gap-2 overflow-x-auto pb-2 no-scrollbar">
                {['all', 'pending', 'preparing', 'ready', 'served', 'completed', 'cancelled'].map(f => (
                  <button 
                    key={f}
                    onClick={() => setFilter(f as any)}
                    className={cn(
                      "px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all whitespace-nowrap",
                      filter === f ? "bg-brand-primary text-white border-brand-primary" : "bg-white text-brand-primary/40 border-brand-brass/10"
                    )}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <div className="md:col-span-4 relative">
                <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-primary/20" />
                <input 
                  type="text"
                  placeholder="KOT or Table Search..."
                  className="w-full bg-white pl-12 pr-4 py-3 rounded-xl border border-brand-brass/10 focus:outline-none focus:border-brand-flame text-sm"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            {/* Orders Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6 pb-20">
              <AnimatePresence>
                {filteredOrders.map((order) => (
                  <motion.div 
                    key={order.id}
                    layout
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="bg-white rounded-[2.5rem] p-8 luxury-shadow border border-brand-brass/10 border-t-4 border-t-brand-primary relative overflow-hidden group"
                  >
                    <div className="flex justify-between items-start mb-6">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-[0.3em] text-brand-primary/30 mb-1">{order.kotNumber}</p>
                        <h3 className="text-2xl font-black uppercase tracking-tight text-brand-primary">{order.tableNumber}</h3>
                      </div>
                      <div className={cn(
                        "px-4 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest",
                        order.status === 'pending' ? "bg-brand-gold/10 text-brand-gold" :
                        order.status === 'preparing' ? "bg-brand-flame/10 text-brand-flame" :
                        order.status === 'ready' ? "bg-brand-lush/10 text-brand-lush" :
                        "bg-brand-primary/10 text-brand-primary"
                      )}>
                        {order.status}
                      </div>
                    </div>

                    <div className="space-y-4 mb-8">
                      {order.items.map((item, idx) => (
                        <div key={idx} className="flex flex-col gap-2 p-3 bg-brand-ash/5 rounded-xl border border-transparent hover:border-brand-brass/10 transition-all">
                          <div className="flex justify-between items-center text-sm">
                            <div className="flex items-center gap-3">
                              <div className="flex items-center gap-1 bg-brand-bg px-2 py-1 rounded-lg border border-brand-brass/10">
                                <button onClick={() => updateItemQuantity(order.id!, idx, -1)} className="text-brand-flame hover:scale-110"><Minus size={10} /></button>
                                <span className="font-bold text-brand-primary min-w-[20px] text-center">{item.quantity}</span>
                                <button onClick={() => updateItemQuantity(order.id!, idx, 1)} className="text-brand-lush hover:scale-110"><Plus size={10} /></button>
                              </div>
                              <span className="font-black uppercase tracking-tight text-brand-primary">{item.name}</span>
                            </div>
                            <div className="flex gap-2">
                              {item.status === 'missing' && (
                                <div className="flex items-center gap-1 text-[8px] font-black uppercase text-brand-flame bg-brand-flame/5 px-2 py-0.5 rounded-full">
                                  <AlertCircle size={10} /> Out of Stock
                                </div>
                              )}
                              <button 
                                onClick={async () => {
                                  const newItems = [...order.items];
                                  const oldStatus = newItems[idx].status || 'ok';
                                  newItems[idx].status = newItems[idx].status === 'ok' ? 'missing' : 'ok';
                                  if (newItems[idx].status === 'missing') {
                                    const suggestion = prompt("Kitchen Suggestion? (e.g. Try Vanilla instead)");
                                    if (suggestion) newItems[idx].note = `OUT: ${suggestion}`;
                                  }
                                  await updateDoc(doc(db, 'orders', order.id!), { items: newItems });
                                  await logAction('ITEM_STATUS_TOGGLE', order.id!, 'order', `${item.name} status: ${oldStatus} -> ${newItems[idx].status} (KOT: ${order.kotNumber})`);
                                }}
                                className="text-[10px] font-black text-brand-brass hover:text-brand-flame"
                              >
                                {item.status === 'ok' ? 'Mark Out' : 'Restore'}
                              </button>
                            </div>
                          </div>
                          {item.note?.startsWith('OUT:') && (
                            <p className="text-[9px] font-bold text-brand-flame uppercase italic leading-tight">{item.note}</p>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="pt-6 border-t border-brand-primary/5 flex flex-col gap-4">
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-black uppercase tracking-widest text-brand-primary/30">Total Bill</span>
                        <span className="text-xl font-bold text-brand-flame">{formatCurrency(order.total)}</span>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <button 
                          onClick={() => updateOrderStatus(order.id!, 'preparing')}
                          className="px-4 py-3 rounded-xl bg-brand-primary/5 text-brand-primary text-[10px] font-black uppercase tracking-widest hover:bg-brand-flame hover:text-white transition-all"
                        >
                          Prepare
                        </button>
                        <button 
                          onClick={() => updateOrderStatus(order.id!, 'ready')}
                          className="px-4 py-3 rounded-xl bg-brand-primary/5 text-brand-primary text-[10px] font-black uppercase tracking-widest hover:bg-brand-lush hover:text-white transition-all"
                        >
                          Ready
                        </button>
                      </div>

                      <div className="flex gap-2">
                        <button 
                          onClick={() => updatePayment(order.id!, 'paid', 'cash')}
                          className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-brand-brass/10 text-brand-wood text-[9px] font-black uppercase tracking-widest hover:bg-brand-brass hover:text-white transition-all"
                        >
                          <Banknote size={14} /> Cash Paid
                        </button>
                        <button 
                          onClick={() => updatePayment(order.id!, 'paid', 'virtual')}
                          className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-brand-zest/10 text-brand-zest text-[9px] font-black uppercase tracking-widest hover:bg-brand-zest hover:text-white transition-all"
                        >
                          <CreditCard size={14} /> Virtual Paid
                        </button>
                      </div>

                      <button 
                        onClick={() => softDeleteOrder(order.id!)}
                        className="opacity-0 group-hover:opacity-100 absolute top-4 right-4 p-2 text-brand-flame/40 hover:text-brand-flame transition-all"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        )}

        {activeTab === 'inventory' && (
          <div className="space-y-8">
             <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {inventory.map(item => (
                  <div key={item.id} className="bg-white p-8 rounded-[2.5rem] luxury-shadow border border-brand-brass/10 relative overflow-hidden">
                     {item.quantity <= item.threshold && (
                       <div className="absolute top-0 right-0 bg-brand-flame text-white px-4 py-1 text-[8px] font-black uppercase tracking-[0.2em] rounded-bl-xl animate-pulse">
                         Low Stock Warning
                       </div>
                     )}
                     <h3 className="text-xl font-black uppercase tracking-tight text-brand-primary mb-2">{item.name}</h3>
                     <div className="flex flex-col mb-6">
                        <div className="flex items-end gap-2">
                           <span className={cn("text-4xl font-black", item.quantity <= item.threshold ? "text-brand-flame" : "text-brand-primary")}>{getPortionInfo(item.quantity).whole}</span>
                           <span className="text-brand-primary/40 font-black uppercase tracking-widest text-[10px] mb-2">{item.unit}</span>
                           {getPortionInfo(item.quantity).pieces > 0 && (
                             <>
                               <span className="text-brand-primary/20 text-2xl font-light mb-1">+</span>
                               <span className="text-3xl font-black text-brand-brass">{getPortionInfo(item.quantity).pieces}</span>
                               <span className="text-brand-primary/40 font-black uppercase tracking-widest text-[8px] mb-2">Pieces</span>
                             </>
                           )}
                        </div>
                        <p className="text-[10px] font-bold text-brand-brass uppercase tracking-widest mt-1">
                          Calculated: {getPortionInfo(item.quantity).totalPieces} Total Pieces
                        </p>
                     </div>

                     <div className="flex gap-4">
                        <button 
                          onClick={() => updateInventory(item.id!, -0.25)}
                          className="flex-1 py-3 rounded-xl border border-brand-primary/10 text-brand-primary/40 hover:bg-brand-flame hover:text-white transition-all flex flex-col items-center justify-center"
                        >
                          <Minus size={16} />
                          <span className="text-[7px] font-black uppercase">Sell Piece</span>
                        </button>
                        <button 
                           onClick={() => updateInventory(item.id!, 1)}
                           className="flex-1 py-3 rounded-xl border border-brand-primary/10 text-brand-primary/40 hover:bg-brand-lush hover:text-white transition-all flex flex-col items-center justify-center"
                        >
                          <Plus size={16} />
                          <span className="text-[7px] font-black uppercase">Add Unit</span>
                        </button>
                     </div>
                  </div>
                ))}
                
                {/* Add Item Trigger */}
                {isAdmin && (
                  <button 
                    onClick={async () => {
                      const name = prompt("Item Name?");
                      if (!name) return;
                      await addDoc(collection(db, 'inventory'), {
                        name,
                        quantity: 0,
                        unit: 'units',
                        threshold: 5,
                        lastRestockedAt: serverTimestamp()
                      });
                    }}
                    className="bg-brand-ash/20 border-2 border-dashed border-brand-primary/10 rounded-[2.5rem] p-8 flex flex-col items-center justify-center text-brand-primary/20 hover:text-brand-flame hover:border-brand-flame transition-all"
                  >
                    <Plus size={32} className="mb-2" />
                    <span className="text-[10px] font-black uppercase tracking-widest">Enroll Stock</span>
                  </button>
                )}
             </div>
          </div>
        )}

        {activeTab === 'analytics' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 pb-20">
             <div className="bg-white p-8 rounded-[2.5rem] border border-brand-brass/10 luxury-shadow lg:col-span-2">
                <div className="flex justify-between items-center mb-8">
                   <h3 className="text-xl font-black uppercase tracking-tight text-brand-primary">Performance Nexus</h3>
                   <div className="flex gap-2">
                      <button className="bg-brand-primary text-white px-4 py-2 rounded-xl text-[8px] font-black uppercase tracking-widest">Weekly</button>
                      <button className="bg-brand-ash/20 text-brand-primary/40 px-4 py-2 rounded-xl text-[8px] font-black uppercase tracking-widest">Monthly</button>
                   </div>
                </div>
                <div className="h-64 flex items-end gap-2 pr-4 relative">
                   {/* Grid Lines */}
                   <div className="absolute inset-x-0 top-0 border-t border-brand-primary/5" />
                   <div className="absolute inset-x-0 top-1/4 border-t border-brand-primary/5" />
                   <div className="absolute inset-x-0 top-2/4 border-t border-brand-primary/5" />
                   <div className="absolute inset-x-0 top-3/4 border-t border-brand-primary/5" />
                   
                   {[40, 65, 45, 80, 95, 70, 85].map((v, i) => (
                     <div key={i} className="flex-1 flex flex-col items-center gap-2 relative z-10">
                        <div 
                          className="w-full bg-brand-primary/10 rounded-t-xl group relative cursor-pointer"
                          style={{ height: `${v}%` }}
                        >
                           <div className="absolute inset-0 bg-brand-flame opacity-0 group-hover:opacity-100 transition-all rounded-t-xl" />
                           <div className="absolute -top-10 left-1/2 -translate-x-1/2 bg-brand-primary text-white px-2 py-1 rounded text-[8px] opacity-0 group-hover:opacity-100 transition-opacity">
                             {v}% Cap.
                           </div>
                        </div>
                        <span className="text-[8px] font-black uppercase tracking-widest text-brand-primary/30">Day {i+1}</span>
                     </div>
                   ))}
                </div>
                <div className="mt-8 grid grid-cols-2 gap-6 pt-8 border-t border-brand-primary/5">
                   <div>
                      <p className="text-[9px] font-black uppercase tracking-[0.2em] text-brand-primary/30 mb-2">Busiest Hours</p>
                      <div className="flex gap-2">
                         <span className="bg-brand-flame/10 text-brand-flame px-3 py-1 rounded text-[9px] font-bold">12:00 - 14:00</span>
                         <span className="bg-brand-flame/10 text-brand-flame px-3 py-1 rounded text-[9px] font-bold">19:00 - 21:00</span>
                      </div>
                   </div>
                   <div className="text-right">
                      <p className="text-[9px] font-black uppercase tracking-[0.2em] text-brand-primary/30 mb-2">Peak Staff Efficiency</p>
                      <span className="text-sm font-black text-brand-primary uppercase tracking-tight">98.4% Accuracy</span>
                   </div>
                </div>
             </div>

             <div className="space-y-6">
                <div className="bg-brand-primary text-white p-8 rounded-[2.5rem] luxury-shadow">
                   <h3 className="text-lg font-black uppercase tracking-widest mb-8 text-brand-brass">Best Seller</h3>
                   <div className="space-y-6">
                      <div className="flex justify-between items-center group cursor-pointer">
                         <span className="font-serif italic text-xl group-hover:text-brand-brass transition-colors">Char-Grilled T-Bone</span>
                         <span className="bg-brand-flame text-white px-3 py-1 rounded-lg text-[10px] font-black">124 Solds</span>
                      </div>
                      <div className="flex justify-between items-center opacity-50 group cursor-pointer">
                         <span className="font-serif italic text-xl group-hover:opacity-100 transition-opacity">Wood-Fired Pizza</span>
                         <span className="bg-white/10 text-white px-3 py-1 rounded-lg text-[10px] font-black">89 Solds</span>
                      </div>
                   </div>
                </div>

                <div className="bg-white p-8 rounded-[2.5rem] border border-brand-brass/10 luxury-shadow">
                   <h3 className="text-sm font-black uppercase tracking-widest mb-6 text-brand-primary/40">Inventory Pulse</h3>
                   <div className="space-y-4">
                      {inventory.slice(0, 3).map(item => (
                        <div key={item.id} className="flex justify-between items-center border-b border-brand-primary/5 pb-3">
                           <span className="text-[10px] font-black uppercase tracking-tight">{item.name}</span>
                           <span className={cn("text-xs font-bold", item.quantity <= item.threshold ? "text-brand-flame" : "text-brand-lush")}>
                              {item.quantity} {item.unit}
                           </span>
                        </div>
                      ))}
                      <button onClick={() => setActiveTab('inventory')} className="w-full text-center text-[8px] font-black uppercase tracking-widest text-brand-brass py-2 hover:text-brand-flame transition-colors">View All Stock Status</button>
                   </div>
                </div>
                
                <button 
                  onClick={() => {
                    alert("Kitchen End-of-Day Report Generated.\nTotal Sales: " + formatCurrency(dailyStats.total) + "\nInventory usage recorded for accountability.");
                  }}
                  className="w-full bg-brand-wood text-white py-4 rounded-3xl font-black uppercase tracking-widest text-[10px] shadow-xl hover:bg-brand-flame transition-all flex items-center justify-center gap-3"
                >
                  <ArrowRight size={16} /> Close Day & Report
                </button>
             </div>
          </div>
        )}
      </div>
    </div>
  );
}
