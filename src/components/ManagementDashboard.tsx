import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, query, getDocs, doc, setDoc, getDoc, deleteDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { Order, MenuItem, AuditLog, Attendance, Admin } from '../types';
import { formatCurrency, cn } from '../lib/utils';
import { User as FirebaseUser } from 'firebase/auth';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, PieChart, Pie } from 'recharts';
import { TrendingUp, Award, Box, ShieldCheck, AlertCircle, RefreshCw, Plus, Edit2, Trash2, X, Check } from 'lucide-react';
import { CATEGORIES, INITIAL_MENU } from '../constants';

export default function ManagementDashboard({ user }: { user: FirebaseUser | null }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showMenuEditor, setShowMenuEditor] = useState(false);
  const [editingItem, setEditingItem] = useState<Partial<MenuItem> | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);
  const [activeTab, setActiveTab] = useState<'analytics' | 'accountability'>('analytics');
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [currentUserRole, setCurrentUserRole] = useState<'owner' | 'admin' | null>(null);

  const fetchDashboardData = async () => {
    setLoading(true);
    try {
      // Fetch Orders
      const ordersQ = query(collection(db, 'orders'));
      const ordersSnapshot = await getDocs(ordersQ).catch(e => handleFirestoreError(e, OperationType.LIST, 'orders'));
      const newOrders = ordersSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Order));
      setOrders(newOrders);

      // Fetch Menu
      const menuQ = query(collection(db, 'menu'));
      const menuSnapshot = await getDocs(menuQ).catch(e => handleFirestoreError(e, OperationType.LIST, 'menu'));
      const items = menuSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as MenuItem));
      setMenuItems(items);

      // Fetch Accountability Data
      const logsSnapshot = await getDocs(query(collection(db, 'auditLogs'))).catch(e => handleFirestoreError(e, OperationType.LIST, 'auditLogs'));
      setAuditLogs(logsSnapshot.docs.map(d => ({ id: d.id, ...d.data() } as AuditLog)).sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0)));

      const attendanceSnapshot = await getDocs(query(collection(db, 'attendance'))).catch(e => handleFirestoreError(e, OperationType.LIST, 'attendance'));
      setAttendance(attendanceSnapshot.docs.map(d => ({ id: d.id, ...d.data() } as Attendance)).sort((a, b) => (b.loginAt?.seconds || 0) - (a.loginAt?.seconds || 0)));

      const adminsSnapshot = await getDocs(query(collection(db, 'admins'))).catch(e => handleFirestoreError(e, OperationType.LIST, 'admins'));
      setAdmins(adminsSnapshot.docs.map(d => ({ id: d.id, ...d.data() } as Admin)));

      if (user) {
        const adminDoc = await getDoc(doc(db, 'admins', user.uid)).catch(e => handleFirestoreError(e, OperationType.GET, `admins/${user.uid}`));
        if (adminDoc.exists()) {
          setIsAdmin(true);
          setCurrentUserRole(adminDoc.data().role);
        }
      }
    } catch (e) {
      console.error("Fetch error:", e);
    } finally {
      setLoading(false);
    }
  };

  const toggleAdminApproval = async (adminId: string, currentStatus: boolean) => {
    if (currentUserRole !== 'owner') return;
    try {
      await setDoc(doc(db, 'admins', adminId), { isApproved: !currentStatus }, { merge: true });
      fetchDashboardData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${adminId}`);
    }
  };

  const seedSampleMenu = async () => {
    if (!confirm("This will populate the live menu with standard Gaucho selections. Proceed?")) return;
    setIsSeeding(true);
    try {
      for (const item of INITIAL_MENU) {
        await setDoc(doc(db, 'menu', item.id), item);
      }
      fetchDashboardData();
    } catch (e) {
      console.error("Seed failed:", e);
    } finally {
      setIsSeeding(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, [user]);

  const setupAdmin = async () => {
    if (!user) return;
    try {
      await setDoc(doc(db, 'admins', user.uid), {
        email: user.email,
        name: user.displayName,
        grantedAt: new Date(),
        role: 'admin',
        isApproved: false
      });
      alert("Access request sent to owner.");
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `admins/${user.uid}`);
    }
  };

  const saveMenuItem = async () => {
    if (!editingItem || !editingItem.name || !editingItem.price || !editingItem.category) return;
    
    try {
      const id = editingItem.id || `item_${Date.now()}`;
      await setDoc(doc(db, 'menu', id), {
        ...editingItem,
        id,
        available: editingItem.available ?? true,
        image: editingItem.image || `https://picsum.photos/seed/${id}/800/600`
      }, { merge: true });
      
      setEditingItem(null);
      fetchDashboardData();
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `menu/${editingItem.id || 'new'}`);
    }
  };

  const deleteMenuItem = async (id: string) => {
    if (!confirm("Are you sure you want to extinguish this item from the collection?")) return;
    try {
      await deleteDoc(doc(db, 'menu', id));
      fetchDashboardData();
    } catch (e) {
      console.error("Delete failed:", e);
    }
  };

  // Data Processing
  const stats = useMemo(() => {
    const totalSales = orders.reduce((sum, o) => sum + o.total, 0);
    const avgOrderValue = orders.length > 0 ? totalSales / orders.length : 0;
    
    const itemCounts: Record<string, { name: string, count: number, revenue: number }> = {};
    const dayOfWeekStats: Record<string, number> = { 'Sun': 0, 'Mon': 0, 'Tue': 0, 'Wed': 0, 'Thu': 0, 'Fri': 0, 'Sat': 0 };
    const hourlyStats: Record<number, number> = {};
    for (let i = 0; i < 24; i++) hourlyStats[i] = 0;

    const validOrders = orders.filter(o => !o.isDeleted && o.status !== 'cancelled');
    const cancelledOrdersCount = orders.filter(o => o.isDeleted || o.status === 'cancelled').length;
    
    validOrders.forEach(o => {
      try {
        const date = o.createdAt?.toDate ? o.createdAt.toDate() : (o.createdAt instanceof Date ? o.createdAt : new Date());
        const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()] || 'Sun';
        const hour = date.getHours();
        
        dayOfWeekStats[day] = (dayOfWeekStats[day] || 0) + (o.total || 0);
        hourlyStats[hour] = (hourlyStats[hour] || 0) + (o.total || 0);

        o.items?.forEach(item => {
          if (!item.menuItemId) return;
          if (!itemCounts[item.menuItemId]) {
            itemCounts[item.menuItemId] = { name: item.name || 'Unknown', count: 0, revenue: 0 };
          }
          itemCounts[item.menuItemId].count += (item.quantity || 0);
          itemCounts[item.menuItemId].revenue += (item.quantity || 0) * (item.price || 0);
        });
      } catch (err) {
        console.error("Error processing order for stats:", err);
      }
    });

    const topItems = Object.values(itemCounts)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const chartData = topItems.map(item => ({
      name: item.name,
      sales: item.count,
      revenue: item.revenue
    }));

    const dayChartData = Object.entries(dayOfWeekStats).map(([name, revenue]) => ({ name, revenue }));
    const hourChartData = Object.entries(hourlyStats).map(([hour, revenue]) => ({ hour: `${hour}:00`, revenue }));

    const flowStats = {
      issue: orders.filter(o => o.status === 'issue').length,
      ready: orders.filter(o => o.status === 'ready').length,
      preparing: orders.filter(o => o.status === 'preparing').length,
      pending: orders.filter(o => o.status === 'pending').length,
      online: orders.filter(o => o.isOnlineOrder).length,
      ground: orders.filter(o => !o.isOnlineOrder).length,
      cancelled: cancelledOrdersCount
    };

    return { totalSales: validOrders.reduce((sum, o) => sum + o.total, 0), avgOrderValue: validOrders.length > 0 ? (validOrders.reduce((sum, o) => sum + o.total, 0) / validOrders.length) : 0, chartData, dayChartData, hourChartData, ordersCount: orders.length, flowStats };
  }, [orders]);

  if (!user) {
    return (
      <div className="h-[70vh] flex flex-col items-center justify-center text-center p-12 bg-white/40 rounded-[4rem] backdrop-blur-xl border border-brand-brass/20 luxury-shadow">
        <div className="w-20 h-20 bg-brand-bg rounded-full flex items-center justify-center mb-8 border border-brand-brass/30 shadow-inner">
          <ShieldCheck size={40} className="text-brand-flame stroke-[1.5px]" />
        </div>
        <h2 className="font-sans text-4xl font-black uppercase tracking-tighter mb-4">Insights <span className="text-brand-flame">Reserved</span></h2>
        <p className="text-brand-primary/60 max-w-sm font-serif italic mb-8 leading-relaxed">Identity verification required to reveal portfolio performance. Login to enter the executive chamber.</p>
        <div className="w-48 h-px bg-brand-brass/30" />
      </div>
    );
  }

  const CHART_COLORS = ['#b91c1c', '#5d4037', '#c2975d', '#7f1d1d', '#2c1810'];

  return (
    <div className="space-y-16">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-10">
        <div>
           <div className="flex items-center gap-3 mb-4">
             <div className="w-10 h-px bg-brand-brass opacity-40" />
             <span className="text-[10px] font-bold uppercase tracking-[0.4em] text-brand-brass">Executive Terminal</span>
          </div>
          <h1 className="font-sans text-6xl font-black uppercase tracking-tighter mb-4">Gaucho <span className="text-brand-flame">Intelligence</span></h1>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-primary/40 leading-relaxed max-w-md italic">
            Performance Analysis Hub &bull; Auditing Excellence
          </p>
        </div>

        <div className="flex gap-4">
          <button 
            onClick={() => setShowMenuEditor(!showMenuEditor)}
            className="flex items-center gap-2 bg-white px-8 py-3 rounded-full text-[10px] font-bold uppercase tracking-[0.2em] border border-brand-brass/30 text-brand-primary hover:bg-brand-wood hover:text-white hover:border-brand-wood transition-all luxury-shadow active:scale-95"
          >
            <Edit2 size={14} />
            Catalogue Suite
          </button>
          
          <div className="flex bg-white rounded-full p-1 border border-brand-brass/20 luxury-shadow">
             <button 
               onClick={() => setActiveTab('analytics')}
               className={cn("px-6 py-3 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all", activeTab === 'analytics' ? "bg-brand-primary text-white" : "text-brand-primary/40 hover:bg-brand-bg")}
             >
               Analytics
             </button>
             <button 
               onClick={() => setActiveTab('accountability')}
               className={cn("px-6 py-3 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all", activeTab === 'accountability' ? "bg-brand-primary text-white" : "text-brand-primary/40 hover:bg-brand-bg")}
             >
               Accountability
             </button>
          </div>
          
          {!isAdmin ? (
            <button 
              onClick={setupAdmin}
              className="bg-brand-flame text-white px-8 py-3 rounded-full text-[10px] font-bold uppercase tracking-[0.2em] hover:bg-brand-ember transition-all luxury-shadow active:scale-95 shadow-xl shadow-brand-flame/20"
            >
              Request Admin
            </button>
          ) : (
            <div className="flex items-center gap-3 bg-brand-primary text-white px-8 py-3 rounded-full border border-brand-primary/20 shadow-lg">
              <ShieldCheck size={14} className="text-brand-brass" />
              <span className="text-[10px] font-bold uppercase tracking-[0.2em]">Validated SupeAdmin</span>
            </div>
          )}
        </div>
      </header>

      {/* Catalogue Management Component */}
      <AnimatePresence>
        {showMenuEditor && (
          <motion.div 
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-white/60 backdrop-blur-xl rounded-[4rem] p-12 border border-brand-brass/20 luxury-shadow mb-16 border-t-8 border-t-brand-wood/30">
              <div className="flex justify-between items-center mb-12">
                <h2 className="font-sans text-3xl font-black uppercase tracking-tighter">Catalogue <span className="text-brand-flame">Editor</span></h2>
                <div className="flex gap-4">
                  {menuItems.length === 0 && (
                    <button 
                      onClick={seedSampleMenu}
                      disabled={isSeeding}
                      className="flex items-center gap-3 bg-brand-brass text-brand-primary px-8 py-3 rounded-2xl text-[10px] font-bold uppercase tracking-widest hover:bg-brand-wood hover:text-white transition-all active:scale-95 shadow-xl shadow-brand-brass/20"
                    >
                      <RefreshCw size={16} className={isSeeding ? "animate-spin" : ""} /> Seed Gallery
                    </button>
                  )}
                  <button 
                    onClick={() => setEditingItem({})}
                    className="flex items-center gap-3 bg-brand-primary text-white px-8 py-3 rounded-2xl text-[10px] font-bold uppercase tracking-widest hover:bg-brand-flame transition-all active:scale-95 shadow-xl shadow-brand-primary/20"
                  >
                    <Plus size={16} /> Forge Entry
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {menuItems.map((item) => (
                  <motion.div 
                    key={item.id}
                    layout
                    className="bg-brand-bg/60 p-8 rounded-[2.5rem] border border-brand-brass/10 flex flex-col justify-between hover:border-brand-brass/30 transition-all group"
                  >
                    <div>
                      <div className="flex justify-between items-start mb-4">
                        <div className="flex-grow">
                          <h4 className="font-black text-lg uppercase tracking-tight text-brand-primary group-hover:text-brand-flame transition-colors leading-tight">{item.name}</h4>
                          <p className="text-sm text-brand-wood font-black tracking-wide mt-1">{formatCurrency(item.price)}</p>
                        </div>
                        <div className="flex gap-2">
                          <button onClick={() => setEditingItem(item)} className="p-3 bg-white rounded-xl border border-brand-brass/10 hover:text-brand-flame transition-all shadow-sm"><Edit2 size={14} /></button>
                          <button onClick={() => deleteMenuItem(item.id)} className="p-3 bg-white rounded-xl border border-brand-brass/10 hover:text-red-500 transition-all shadow-sm"><Trash2 size={14} /></button>
                        </div>
                      </div>
                      <p className="text-[10px] text-brand-primary/40 line-clamp-2 mb-6 italic leading-relaxed font-serif">{item.description}</p>
                    </div>
                    <div className="flex justify-between items-center text-[9px] font-black uppercase tracking-[0.3em] opacity-30 pt-4 border-t border-brand-primary/5">
                      <span>{item.category}</span>
                      <span className={cn(item.available ? "text-green-600" : "text-red-600")}>{item.available ? 'Active' : 'Archived'}</span>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {activeTab === 'analytics' ? (
        <>
          {/* Statistics Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            { label: 'Gross Portfolio', value: formatCurrency(stats.totalSales), icon: TrendingUp, trend: '+14.2% Growth' },
            { label: 'Service Volume', value: stats.ordersCount, icon: Box, trend: 'Coordinated sittings' },
            { label: 'Yield Median', value: formatCurrency(stats.avgOrderValue), icon: Award, trend: 'Per transmission' },
            { label: 'Staff Efficiency', value: 'High', icon: RefreshCw, trend: 'Heartbeat Active' },
          ].map((stat, i) => (
            <motion.div
              key={i}
              className="bg-white/60 p-8 rounded-[3rem] luxury-shadow border border-brand-brass/10 group relative overflow-hidden"
            >
              <stat.icon className="text-brand-flame mb-6 stroke-[1.5px]" size={24} />
              <span className="block text-[9px] uppercase tracking-[0.3em] text-brand-primary/30 font-black mb-2">{stat.label}</span>
              <span className="block text-2xl font-sans font-black mb-2 tracking-tighter">{stat.value}</span>
              <p className="text-[9px] font-bold text-brand-wood/60 uppercase tracking-widest italic">{stat.trend}</p>
            </motion.div>
          ))}
        </div>

        <div className="lg:col-span-4 bg-brand-primary p-8 rounded-[3rem] luxury-shadow border border-brand-brass/20 text-white">
          <h3 className="text-[10px] font-black uppercase tracking-[0.4em] mb-6 text-brand-brass">Current Flow State</h3>
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-white/10 p-4 rounded-2xl">
              <span className="block text-[8px] uppercase tracking-widest text-white/40 mb-1">On Ground</span>
              <span className="text-2xl font-black">{stats.flowStats.ground}</span>
            </div>
            <div className="bg-white/10 p-4 rounded-2xl">
              <span className="block text-[8px] uppercase tracking-widest text-white/40 mb-1">Online</span>
              <span className="text-2xl font-black">{stats.flowStats.online}</span>
            </div>
            <div className="bg-red-500/20 p-4 rounded-2xl border border-red-500/20">
              <span className="block text-[8px] uppercase tracking-widest text-red-500/60 mb-1 font-black">Issue Alerts</span>
              <span className={cn("text-2xl font-black", stats.flowStats.issue > 0 ? "text-red-500" : "text-white/40")}>{stats.flowStats.issue}</span>
            </div>
            <div className="bg-brand-flame/20 p-4 rounded-2xl border border-brand-flame/20">
              <span className="block text-[8px] uppercase tracking-widest text-brand-brass mb-1 font-black">Ready to Serve</span>
              <span className={cn("text-2xl font-black font-sans uppercase tracking-tighter", stats.flowStats.ready > 0 ? "text-brand-brass animate-pulse" : "text-white/20")}>{stats.flowStats.ready > 0 ? 'Wait!' : '0'}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        <div className="bg-white/60 p-12 rounded-[4rem] luxury-shadow border border-brand-brass/20 min-h-[450px]">
          <div className="mb-10">
            <h2 className="font-sans text-3xl font-black uppercase tracking-tighter mb-2">Weekly <span className="text-brand-flame">Pulse</span></h2>
            <p className="text-[10px] uppercase font-bold tracking-[0.3em] text-brand-primary/20">Revenue by Day of Week</p>
          </div>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.dayChartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.1} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fontSize: 10, fontWeight: 700}} />
                <Tooltip />
                <Bar dataKey="revenue" fill="#b91c1c" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white/60 p-12 rounded-[4rem] luxury-shadow border border-brand-brass/20 min-h-[450px]">
          <div className="mb-10">
            <h2 className="font-sans text-3xl font-black uppercase tracking-tighter mb-2">Hourly <span className="text-brand-flame">Traffic</span></h2>
            <p className="text-[10px] uppercase font-bold tracking-[0.3em] text-brand-primary/20">Busy Periods Analysis</p>
          </div>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.hourChartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.1} />
                <XAxis dataKey="hour" axisLine={false} tickLine={false} tick={{fontSize: 8, fontWeight: 700}} />
                <Tooltip />
                <Bar dataKey="revenue" fill="#c2975d" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-8 bg-white/60 p-12 rounded-[4rem] luxury-shadow border border-brand-brass/20 min-h-[550px] border-l-8 border-l-brand-wood/20">
          <div className="mb-14">
            <h2 className="font-sans text-3xl font-black uppercase tracking-tighter mb-2">Portfolio <span className="text-brand-flame">Velocity</span></h2>
            <p className="text-[10px] uppercase font-bold tracking-[0.3em] text-brand-primary/20">Highest Unit Liquidity Analysis</p>
          </div>
          <div className="h-[380px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.chartData} barGap={12}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#1a151308" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: '#2c1810', opacity: 0.5, fontWeight: 700 }} dy={15} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: '#2c1810', opacity: 0.5, fontWeight: 700 }} />
                <Tooltip cursor={{fill: '#2c181005'}} contentStyle={{ backgroundColor: '#f5f2ed', borderRadius: '24px', border: '1px solid #c2975d30', boxShadow: '0 20px 40px rgba(44, 24, 16, 0.1)', fontFamily: 'Inter', fontSize: '11px', fontWeight: 600 }} />
                <Bar dataKey="sales" fill="#2c1810" radius={[12, 12, 0, 0]} barSize={45}>
                  {stats.chartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={index === 0 ? '#b91c1c' : '#5d4037'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white/60 p-12 rounded-[4rem] luxury-shadow border border-brand-brass/20 flex flex-col min-h-[550px] border-r-8 border-r-brand-wood/20">
            <h2 className="font-sans text-3xl font-black uppercase tracking-tighter mb-2">Revenue <span className="text-brand-flame">Yield</span></h2>
            <p className="text-[10px] uppercase font-bold tracking-[0.3em] text-brand-primary/20 mb-12">Concentration Variance</p>
            <div className="flex-grow flex flex-col justify-center items-center">
              <div className="h-[280px] w-full relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={stats.chartData} cx="50%" cy="50%" innerRadius={70} outerRadius={100} paddingAngle={8} dataKey="revenue" stroke="none">
                      {stats.chartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                   <div className="text-center">
                     <p className="text-[8px] uppercase tracking-widest text-brand-primary/40 font-black mb-1">Portfolio</p>
                     <p className="text-lg font-sans font-black text-brand-primary uppercase">Gaucho</p>
                   </div>
                </div>
              </div>
              <div className="w-full space-y-5 pt-12">
                {stats.chartData.map((item, i) => (
                  <div key={i} className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="w-3 h-3 rounded-full shadow-sm" style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }} />
                      <span className="text-[10px] font-black text-brand-primary/60 uppercase tracking-wider">{item.name}</span>
                    </div>
                    <span className="text-[10px] font-black font-sans text-brand-flame bg-brand-flame/5 px-2 py-0.5 rounded-md">{Math.round((item.revenue / (stats.totalSales || 1)) * 100)}%</span>
                  </div>
                ))}
              </div>
            </div>
        </div>
      </div>

      {/* Editor Modal Overlay */}
      <AnimatePresence>
        {editingItem && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-8 bg-brand-primary/80 backdrop-blur-md">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-brand-bg w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[2rem] p-8 md:p-12 border border-brand-brass/30 luxury-shadow relative"
            >
              <div className="absolute top-0 left-0 w-full h-1.5 bg-brand-wood" />
              <div className="flex justify-between items-center mb-8">
                <div>
                  <h3 className="font-sans text-3xl font-black uppercase tracking-tighter">
                    {editingItem.id ? 'Refine Entry' : 'Forge Selection'}
                  </h3>
                  <p className="text-[8px] uppercase tracking-[0.3em] font-bold text-brand-brass mt-1">Catalogue Synchronization Protocol</p>
                </div>
                <button onClick={() => setEditingItem(null)} className="w-10 h-10 rounded-full bg-brand-primary/5 flex items-center justify-center text-brand-primary/20 hover:text-brand-flame transition-all active:scale-90"><X size={20} /></button>
              </div>

              <div className="space-y-8">
                {editingItem.image && (
                  <div className="w-full h-40 rounded-2xl overflow-hidden border border-brand-brass/20 shadow-inner">
                    <img src={editingItem.image} alt="Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  </div>
                )}
                <div className="group">
                  <label className="text-[8px] font-black uppercase tracking-[0.3em] text-brand-primary/30 mb-2 block group-focus-within:text-brand-flame transition-colors">Selection Identity</label>
                  <input 
                    type="text" 
                    placeholder="Item title..."
                    value={editingItem.name || ''} 
                    onChange={e => setEditingItem({...editingItem, name: e.target.value})}
                    className="w-full bg-white/50 border-b border-brand-primary/5 px-0 py-2 focus:outline-none focus:border-brand-wood transition-colors font-sans text-xl font-black uppercase tracking-tight placeholder:opacity-10"
                  />
                </div>
                <div className="group">
                  <label className="text-[8px] font-black uppercase tracking-[0.3em] text-brand-primary/30 mb-2 block group-focus-within:text-brand-flame transition-colors">Visual Asset URL</label>
                  <input 
                    type="text" 
                    placeholder="https://images.unsplash.com/..."
                    value={editingItem.image || ''} 
                    onChange={e => setEditingItem({...editingItem, image: e.target.value})}
                    className="w-full bg-white/50 border-b border-brand-primary/5 px-0 py-2 focus:outline-none focus:border-brand-wood transition-colors font-sans text-sm font-bold uppercase tracking-tight placeholder:opacity-10"
                  />
                </div>
                <div className="grid grid-cols-2 gap-8">
                  <div className="group">
                    <label className="text-[8px] font-black uppercase tracking-[0.3em] text-brand-primary/30 mb-2 block">Valuation (UGX)</label>
                    <input 
                      type="number" 
                      value={editingItem.price || ''} 
                      onChange={e => setEditingItem({...editingItem, price: Number(e.target.value)})}
                      className="w-full bg-white/50 border-b border-brand-primary/5 px-0 py-2 focus:outline-none focus:border-brand-flame text-xl font-sans font-black"
                    />
                  </div>
                  <div className="group">
                    <label className="text-[8px] font-black uppercase tracking-[0.3em] text-brand-primary/30 mb-2 block">Categorization</label>
                    <div className="grid grid-cols-2 gap-3">
                      <select 
                        value={editingItem.category || ''} 
                        onChange={e => setEditingItem({...editingItem, category: e.target.value})}
                        className="w-full bg-white/50 border-b border-brand-primary/5 px-0 py-2 focus:outline-none focus:border-brand-wood text-[8px] font-black uppercase tracking-[0.2em] appearance-none"
                      >
                        <option value="">Category...</option>
                        {CATEGORIES.filter(c => c.id !== 'all').map(c => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                      <select 
                        value={editingItem.dept || ''} 
                        onChange={e => setEditingItem({...editingItem, dept: e.target.value as any})}
                        className="w-full bg-white/50 border-b border-brand-primary/5 px-0 py-2 focus:outline-none focus:border-brand-wood text-[8px] font-black uppercase tracking-[0.2em] appearance-none"
                      >
                        <option value="">Department...</option>
                        <option value="Kitchen">Kitchen</option>
                        <option value="Grill">Grill</option>
                        <option value="Bar">Bar</option>
                      </select>
                    </div>
                  </div>
                </div>
                <div className="group">
                  <label className="text-[8px] font-black uppercase tracking-[0.3em] text-brand-primary/30 mb-2 block">Curated Narrative</label>
                  <textarea 
                    placeholder="Describe the excellence..."
                    value={editingItem.description || ''} 
                    onChange={e => setEditingItem({...editingItem, description: e.target.value})}
                    className="w-full bg-white/50 border-b border-brand-primary/5 px-0 py-2 focus:outline-none focus:border-brand-wood h-24 resize-none font-serif italic text-base leading-relaxed placeholder:opacity-10"
                  />
                </div>
                
                <div className="flex gap-4 pt-6">
                  <button 
                    onClick={saveMenuItem}
                    className="flex-grow bg-brand-primary text-white py-4 rounded-2xl font-black uppercase tracking-[0.3em] text-[10px] flex items-center justify-center gap-3 hover:bg-brand-flame transition-all shadow-xl active:scale-[0.98]"
                  >
                    <Check size={16} /> Commit Selection
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
        </>
      ) : (
        <div className="space-y-12">
           <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
              {/* Audit Logs */}
              <div className="bg-white/60 p-12 rounded-[4rem] luxury-shadow border border-brand-brass/20 overflow-hidden">
                <h3 className="text-xl font-black uppercase tracking-tight text-brand-primary mb-8">System Audit Trail</h3>
                <div className="space-y-4 max-h-[600px] overflow-y-auto pr-4 no-scrollbar">
                   {auditLogs.map(log => (
                     <div key={log.id} className="p-4 bg-brand-ash/5 rounded-2xl border border-brand-primary/5">
                        <div className="flex justify-between items-start mb-2">
                           <span className="text-[10px] font-black uppercase tracking-widest text-brand-flame">{log.action}</span>
                           <span className="text-[8px] text-brand-primary/30">{log.timestamp?.toDate().toLocaleString()}</span>
                        </div>
                        <p className="text-xs font-serif italic text-brand-primary mb-2">"{log.details}"</p>
                        <p className="text-[9px] font-black uppercase tracking-tight text-brand-primary/40">By: {log.performerName}</p>
                     </div>
                   ))}
                </div>
              </div>

              {/* Attendance */}
              <div className="bg-white/60 p-12 rounded-[4rem] luxury-shadow border border-brand-brass/20">
                <h3 className="text-xl font-black uppercase tracking-tight text-brand-primary mb-8">Staff Attendance</h3>
                <div className="space-y-4 max-h-[600px] overflow-y-auto pr-4 no-scrollbar">
                   {attendance.map(record => (
                     <div key={record.id} className="flex justify-between items-center p-4 border-b border-brand-primary/5">
                        <div>
                           <p className="text-sm font-black text-brand-primary">{record.userName}</p>
                           <p className="text-[9px] text-brand-primary/40">In: {record.loginAt?.toDate().toLocaleTimeString()}</p>
                        </div>
                        <span className={cn("px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest", record.status === 'active' ? "bg-brand-lush/10 text-brand-lush" : "bg-brand-primary/10 text-brand-primary")}>
                           {record.status}
                        </span>
                     </div>
                   ))}
                </div>
              </div>
           </div>

           {/* Admin Management (Only for Owners) */}
           {currentUserRole === 'owner' && (
             <div className="bg-brand-primary text-white p-12 rounded-[4rem] luxury-shadow">
                <h3 className="text-2xl font-black uppercase tracking-tight text-brand-brass mb-8">Staff Permissions Control</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                   {admins.map(admin => (
                     <div key={admin.id} className="bg-white/10 p-6 rounded-3xl border border-white/10 flex flex-col justify-between h-full">
                        <div>
                           <div className="flex justify-between items-start mb-4">
                              <p className="text-lg font-black text-white leading-tight">{admin.name}</p>
                              <span className="bg-brand-brass text-brand-primary px-2 py-0.5 rounded text-[8px] font-black uppercase">{admin.role}</span>
                           </div>
                           <p className="text-[10px] text-white/40 mb-6">{admin.email}</p>
                        </div>
                        <button 
                          onClick={() => toggleAdminApproval(admin.id!, admin.isApproved)}
                          className={cn(
                             "w-full py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                             admin.isApproved ? "bg-red-500/20 text-red-400 hover:bg-red-500 hover:text-white" : "bg-brand-lush/20 text-brand-lush hover:bg-brand-lush hover:text-white"
                          )}
                        >
                           {admin.isApproved ? 'Revoke Access' : 'Approve Staff'}
                        </button>
                     </div>
                   ))}
                </div>
             </div>
           )}

           {/* Deleted Orders Oversight */}
           {currentUserRole === 'owner' && (
             <div className="bg-white/60 p-12 rounded-[4rem] luxury-shadow border border-brand-brass/20">
                <h3 className="text-xl font-black uppercase tracking-tight text-brand-primary mb-8">Deleted Order Oversight (Accountability)</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                   {orders.filter(o => o.isDeleted).map(order => (
                     <div key={order.id} className="p-6 bg-brand-ash/5 rounded-3xl border border-brand-flame/10 opacity-60">
                        <div className="flex justify-between mb-4">
                           <span className="text-[9px] font-black uppercase tracking-widest text-brand-flame">DELETED KOT: {order.kotNumber}</span>
                           <span className="text-[8px] text-brand-primary/40">{order.deletedAt?.toDate().toLocaleString()}</span>
                        </div>
                        <p className="text-sm font-bold text-brand-primary mb-2">Table: {order.tableNumber}</p>
                        <p className="text-xs text-brand-primary/60 mb-4">{order.items.map(i => `${i.quantity}x ${i.name}`).join(', ')}</p>
                        <p className="text-sm font-black text-brand-flame">{formatCurrency(order.total)}</p>
                     </div>
                   ))}
                </div>
             </div>
           )}
        </div>
      )}
    </div>
  );
}
