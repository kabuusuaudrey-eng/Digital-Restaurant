import { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Utensils, LayoutDashboard, ClipboardList, Menu as MenuIcon, X, User } from 'lucide-react';
import { auth, loginWithGoogle, handleFirestoreError, OperationType } from './lib/firebase';
import { onAuthStateChanged, User as FirebaseUser, signOut } from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp, updateDoc, collection, query, where, getDocs, addDoc } from 'firebase/firestore';
import { db } from './lib/firebase';
import { cn } from './lib/utils';
import { Admin } from './types';

// Components
import CustomerMenu from './components/CustomerMenu';
import StaffHub from './components/StaffHub';
import ManagementDashboard from './components/ManagementDashboard';
import StewardDashboard from './components/StewardDashboard';

function Navbar({ user }: { user: FirebaseUser | null }) {
  const [isOpen, setIsOpen] = useState(false);
  const location = useLocation();

  const navItems = [
    { name: 'Menu', path: '/', icon: Utensils },
    { name: 'Authority', path: '/authority', icon: ClipboardList },
    { name: 'Analytics', path: '/insights', icon: LayoutDashboard },
  ];

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 px-6 py-4">
      <div className="container mx-auto max-w-7xl">
        <div className="glass rounded-full px-8 py-3 flex items-center justify-between luxury-shadow border-brand-brass/20">
          <Link to="/" className="flex items-center gap-3 group">
            <div className="w-10 h-10 bg-brand-primary rounded-full flex items-center justify-center text-white font-sans font-bold text-xl group-hover:bg-brand-flame transition-colors">G</div>
            <div className="hidden sm:block">
              <span className="font-sans font-bold uppercase tracking-tighter text-lg">Gaucho <span className="text-brand-flame">Grill</span></span>
            </div>
          </Link>

          {/* Desktop Nav */}
          <div className="hidden md:flex items-center gap-10">
            {navItems.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className={cn(
                  "text-[10px] font-bold uppercase tracking-[0.2em] transition-all relative py-1",
                  location.pathname === item.path ? "text-brand-flame" : "text-brand-primary/60 hover:text-brand-primary"
                )}
              >
                {item.name}
                {location.pathname === item.path && (
                  <motion.div layoutId="navlink" className="absolute -bottom-1 left-0 right-0 h-px bg-brand-flame" />
                )}
              </Link>
            ))}
            
            {user ? (
              <div className="flex items-center gap-3 pl-6 border-l border-brand-primary/10">
                <div className="flex flex-col items-end">
                  <span className="text-[9px] uppercase tracking-[0.2em] text-brand-primary/40 leading-none font-bold">Verified</span>
                  <span className="text-xs font-bold text-brand-primary">{user.displayName}</span>
                </div>
                <button 
                  onClick={() => signOut(auth)} 
                  className="w-8 h-8 rounded-full border border-brand-primary/10 flex items-center justify-center text-brand-primary/40 hover:text-red-500 hover:border-red-200 transition-all active:scale-95"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <button 
                onClick={loginWithGoogle}
                className="bg-brand-primary text-white px-6 py-2.5 rounded-full text-[10px] font-bold uppercase tracking-widest hover:bg-brand-wood transition-all luxury-shadow active:scale-95 flex items-center gap-2"
              >
                <User size={14} />
                Staff Portal
              </button>
            )}
          </div>

          <button className="md:hidden text-brand-primary" onClick={() => setIsOpen(!isOpen)}>
            {isOpen ? <X size={24} /> : <MenuIcon size={24} />}
          </button>
        </div>
      </div>

      {/* Mobile Nav */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="absolute top-24 left-6 right-6 glass rounded-3xl p-8 luxury-shadow md:hidden border-brand-brass/20"
          >
            <div className="flex flex-col gap-6">
              {navItems.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setIsOpen(false)}
                  className="flex items-center gap-4 text-sm font-bold uppercase tracking-widest py-3 border-b border-brand-primary/5 text-brand-primary"
                >
                  <item.icon size={18} className="text-brand-flame" />
                  {item.name}
                </Link>
              ))}
              {!user ? (
                <button 
                  onClick={() => { loginWithGoogle(); setIsOpen(false); }}
                  className="bg-brand-primary text-white p-4 rounded-xl text-[10px] font-bold uppercase tracking-widest"
                >
                  Staff Access
                </button>
              ) : (
                <button 
                  onClick={() => { signOut(auth); setIsOpen(false); }}
                  className="text-[10px] font-bold uppercase tracking-widest text-red-500/60 p-4 border border-red-500/10 rounded-xl"
                >
                  Sign Out
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isApproved, setIsApproved] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    return onAuthStateChanged(auth, async (currentUser) => {
      setLoading(true);
      if (currentUser) {
        const adminRef = doc(db, 'admins', currentUser.uid);
        let adminSnap;
        try {
          adminSnap = await getDoc(adminRef);
        } catch (e) {
          handleFirestoreError(e, OperationType.GET, `admins/${currentUser.uid}`);
          setLoading(false);
          return;
        }

        if (!adminSnap.exists()) {
          let adminsSnap;
          try {
            adminsSnap = await getDocs(collection(db, 'admins'));
          } catch (e) {
            handleFirestoreError(e, OperationType.LIST, 'admins');
            setLoading(false);
            return;
          }

          if (adminsSnap.empty) {
             try {
               await setDoc(adminRef, {
                 email: currentUser.email,
                 name: currentUser.displayName || 'System Owner',
                 grantedAt: serverTimestamp(),
                 role: 'owner',
                 isApproved: true
               });
               setIsAdmin(true);
               setIsApproved(true);
             } catch (e) {
               handleFirestoreError(e, OperationType.WRITE, `admins/${currentUser.uid}`);
             }
            setIsAdmin(false);
            setIsApproved(false);
          }
        } else {
          const adminData = adminSnap.data() as Admin;
          setIsAdmin(true);
          setIsApproved(adminData.isApproved);
        }

        // Only record attendance if they ARE an approved admin
        if (adminSnap && adminSnap.exists() && (adminSnap.data() as Admin).isApproved) {
          try {
            await addDoc(collection(db, 'attendance'), {
              userId: currentUser.uid,
              userName: currentUser.displayName || currentUser.email,
              loginAt: serverTimestamp(),
              status: 'active'
            });
          } catch (e) {
            handleFirestoreError(e, OperationType.CREATE, 'attendance');
          }
        }
      } else {
        setIsAdmin(false);
        setIsApproved(false);
      }
      setUser(currentUser);
      setLoading(false);
    });
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-brand-bg flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-brand-primary/10 border-t-brand-flame rounded-full animate-spin" />
          <p className="text-[10px] uppercase font-black tracking-[0.3em] text-brand-primary/40">Synchronizing Identity...</p>
        </div>
      </div>
    );
  }

  return (
    <Router>
      <div className="min-h-screen bg-brand-bg selection:bg-brand-flame selection:text-white">
        <Navbar user={user} />
        
        <main className="container mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-32 pb-24">
          <Routes>
            <Route path="/" element={<CustomerMenu />} />
            <Route 
              path="/authority" 
              element={
                isAdmin && isApproved ? <StewardDashboard user={user} isAdmin={isAdmin} /> : 
                <div className="h-[60vh] flex flex-col items-center justify-center text-center p-12 bg-white/40 rounded-[4rem] backdrop-blur-xl border border-brand-brass/20 luxury-shadow">
                  <div className="w-20 h-20 bg-brand-bg rounded-full flex items-center justify-center mb-8 border border-brand-brass/30 shadow-inner">
                    <User size={40} className="text-brand-flame stroke-[1.5px]" />
                  </div>
                  <h2 className="font-sans text-4xl font-black uppercase tracking-tighter mb-4">Verification <span className="text-brand-flame">Required</span></h2>
                  <p className="text-brand-primary/60 max-w-sm font-serif italic mb-8 leading-relaxed">Staff access is restricted to verified Gaucho personnel. Please authenticate to continue.</p>
                  {!user ? (
                    <button onClick={loginWithGoogle} className="bg-brand-primary text-white px-12 py-4 rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-brand-flame transition-all">Staff Login</button>
                  ) : !isApproved ? (
                    <p className="text-brand-flame font-black uppercase tracking-widest text-xs">Waiting for Admin Approval</p>
                  ) : null}
                </div>
              } 
            />
            <Route 
              path="/insights" 
              element={
                isAdmin && isApproved ? <ManagementDashboard user={user} /> : 
                <div className="h-[60vh] flex flex-col items-center justify-center text-center p-12 bg-white/40 rounded-[4rem] backdrop-blur-xl border border-brand-brass/20 luxury-shadow">
                  <div className="w-20 h-20 bg-brand-bg rounded-full flex items-center justify-center mb-8 border border-brand-brass/30 shadow-inner">
                    <LayoutDashboard size={40} className="text-brand-flame stroke-[1.5px]" />
                  </div>
                  <h2 className="font-sans text-4xl font-black uppercase tracking-tighter mb-4">Executive <span className="text-brand-flame">Gate</span></h2>
                  <p className="text-brand-primary/60 max-w-sm font-serif italic mb-8 leading-relaxed">Financial and performance metrics are reserved for authenticated management. Sign in to proceed.</p>
                  {!user ? (
                    <button onClick={loginWithGoogle} className="bg-brand-primary text-white px-12 py-4 rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-brand-flame transition-all">Executive Login</button>
                  ) : !isApproved ? (
                    <p className="text-brand-flame font-black uppercase tracking-widest text-xs">Awaiting Owner Verification</p>
                  ) : null}
                </div>
              } 
            />
          </Routes>
        </main>

        <footer className="mt-24 border-t border-brand-primary/5 pt-16 pb-12 bg-brand-ash/10">
          <div className="container mx-auto px-4 flex flex-col items-center">
            <div className="w-12 h-px bg-brand-brass mb-8 opacity-40" />
            <div className="font-sans text-3xl font-black uppercase text-brand-primary mb-2">Gaucho <span className="text-brand-flame">Grill</span></div>
            <p className="text-[10px] uppercase tracking-[0.4em] text-brand-primary/40 font-bold mb-12 italic">Uganda's Premier BBQ Experience</p>
            <div className="flex gap-12 text-[10px] uppercase tracking-widest text-brand-primary/30 font-bold">
              <span className="hover:text-brand-flame cursor-pointer transition-colors">Our Story</span>
              <span className="hover:text-brand-flame cursor-pointer transition-colors">The Menu</span>
              <span className="hover:text-brand-flame cursor-pointer transition-colors">Contact</span>
            </div>
            <p className="mt-16 text-[9px] text-brand-primary/20 uppercase tracking-[0.2em] font-medium">© {new Date().getFullYear()} Gaucho Grill Uganda. Refined Excellence.</p>
          </div>
        </footer>
      </div>
    </Router>
  );
}
