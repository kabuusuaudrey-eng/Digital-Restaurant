import { MenuItem, Category } from './types';

export const CATEGORIES: Category[] = [
  { id: 'all', name: 'All', iconName: 'LayoutGrid' },
  { id: 'bbq', name: 'The Charcoal Grill', iconName: 'Flame' },
  { id: 'pizza', name: 'Wood-Fired Pizza', iconName: 'Pizza' },
  { id: 'breakfast', name: 'Breakfast', iconName: 'Coffee' },
  { id: 'drinks', name: 'Drinks', iconName: 'GlassWater' },
];

export const INITIAL_MENU: MenuItem[] = [
  {
    id: 'g1',
    name: 'Gaucho Mixed Special Pizza',
    description: 'Tender chicken, savory beef, fresh vegetables, earthy mushrooms, black olives, melted mozzarella & tomato sauce.',
    price: 43000,
    category: 'pizza',
    image: 'https://picsum.photos/seed/gaucho-pizza/800/600',
    available: true,
    popular: true,
    dept: 'Kitchen'
  },
  {
    id: 'g2',
    name: 'Signature Beef Fillet Steak',
    description: 'Premium Ugandan beef, char-grilled to perfection with your choice of side and Gaucho chimichurri.',
    price: 55000,
    category: 'bbq',
    image: 'https://picsum.photos/seed/gaucho-steak/800/600',
    available: true,
    popular: true,
    dept: 'Grill'
  },
  {
    id: 'g3',
    name: 'Caribbean Chicken Pizza',
    description: 'Tender Caribbean chicken strips, savory mushrooms, green pepper, tomatoes, onions and melted mozzarella cheese.',
    price: 42000,
    category: 'pizza',
    image: 'https://picsum.photos/seed/caribbean-pizza/800/600',
    available: true,
    dept: 'Kitchen'
  },
  {
    id: 'g4',
    name: '3 Beef Samosas',
    description: 'Crispy pastry filled with spiced ground beef, served with deep-fried chili.',
    price: 10000,
    category: 'breakfast',
    image: 'https://picsum.photos/seed/samosas/800/600',
    available: true,
    dept: 'Kitchen'
  },
  {
    id: 'g5',
    name: 'Grilled Pork Ribs',
    description: 'Slow-roasted pork ribs glazed with our signature house BBQ sauce.',
    price: 48000,
    category: 'bbq',
    image: 'https://picsum.photos/seed/pork-ribs/800/600',
    available: true,
    popular: true,
    dept: 'Grill'
  },
  {
    id: 'g6',
    name: 'Sea Breeze Pizza',
    description: 'Prawns, bell peppers, mozzarella cheese, black olives, onions, garlic, oregano.',
    price: 50000,
    category: 'pizza',
    image: 'https://picsum.photos/seed/seafood-pizza/800/600',
    available: true,
    dept: 'Kitchen'
  },
  {
    id: 'g7',
    name: 'Gaucho Tropical Punch',
    description: 'Fresh passion fruit, pineapple, and mango blend with a splash of grenadine.',
    price: 18000,
    category: 'drinks',
    image: 'https://images.unsplash.com/photo-1513558116341-75fbc454123b?auto=format&fit=crop&q=80',
    available: true,
    popular: true,
    dept: 'Bar'
  },
  {
    id: 'g8',
    name: 'Vanilla Milkshake',
    description: 'Premium vanilla bean ice cream blended with fresh dairy cream.',
    price: 15000,
    category: 'drinks',
    image: 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?auto=format&fit=crop&q=80',
    available: true,
    dept: 'Bar'
  },
  {
    id: 'g9',
    name: 'Full Grilled Chicken',
    description: 'Whole chicken marinated in Gaucho spices, charcoal-grilled. Served sliced in 4 succulent portions.',
    price: 45000,
    category: 'bbq',
    image: 'https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80',
    available: true,
    popular: true,
    dept: 'Grill'
  },
  {
    id: 'g10',
    name: 'Gaucho Beef Burger',
    description: 'Double beef patty, caramelized onions, cheddar cheese, secret sauce in a brioche bun.',
    price: 32000,
    category: 'bbq',
    image: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&q=80',
    available: true,
    dept: 'Grill'
  },
  {
    id: 'g11',
    name: 'Fresh Passion Juice',
    description: 'Natural fresh passion fruit juice, served chilled.',
    price: 8000,
    category: 'drinks',
    image: 'https://images.unsplash.com/photo-1595981267035-7b04ca84a82d?auto=format&fit=crop&q=80',
    available: true,
    dept: 'Bar'
  },
  {
    id: 'g12',
    name: 'Margherita Pizza',
    description: 'Classic wood-fired pizza with tomato sauce, fresh basil, and mozzarella.',
    price: 35000,
    category: 'pizza',
    image: 'https://images.unsplash.com/photo-1574071318508-1cdbad80ad38?auto=format&fit=crop&q=80',
    available: true,
    dept: 'Kitchen'
  }
];
