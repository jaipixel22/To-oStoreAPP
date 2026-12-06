export type Product = {
  id: string;
  name: string;
  category: string;
  price: number;
  emoji: string;
  color: string;
  rating: number;
};

export const categories = ['Todos', 'Ropa', 'Tecnología', 'Hogar', 'Accesorios'] as const;

export const products: Product[] = [
  {
    id: '1',
    name: 'Camiseta Oversize',
    category: 'Ropa',
    price: 24.99,
    emoji: '👕',
    color: '#FFE8D6',
    rating: 4.6,
  },
  {
    id: '2',
    name: 'Auriculares Wireless',
    category: 'Tecnología',
    price: 59.9,
    emoji: '🎧',
    color: '#DDEBFF',
    rating: 4.8,
  },
  {
    id: '3',
    name: 'Lámpara de Mesa',
    category: 'Hogar',
    price: 34.5,
    emoji: '💡',
    color: '#FFF4CC',
    rating: 4.4,
  },
  {
    id: '4',
    name: 'Mochila Urbana',
    category: 'Accesorios',
    price: 44.0,
    emoji: '🎒',
    color: '#E3F5E5',
    rating: 4.7,
  },
  {
    id: '5',
    name: 'Sneakers Classic',
    category: 'Ropa',
    price: 79.99,
    emoji: '👟',
    color: '#F6E2FF',
    rating: 4.5,
  },
  {
    id: '6',
    name: 'Reloj Inteligente',
    category: 'Tecnología',
    price: 129.0,
    emoji: '⌚',
    color: '#E7ECF3',
    rating: 4.9,
  },
  {
    id: '7',
    name: 'Maceta Decorativa',
    category: 'Hogar',
    price: 18.75,
    emoji: '🪴',
    color: '#E6F4EA',
    rating: 4.3,
  },
  {
    id: '8',
    name: 'Gafas de Sol',
    category: 'Accesorios',
    price: 29.99,
    emoji: '🕶️',
    color: '#FFE3E3',
    rating: 4.2,
  },
];
