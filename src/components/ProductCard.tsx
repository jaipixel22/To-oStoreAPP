import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { Product } from '../data/products';

type Props = {
  product: Product;
  onAdd: (product: Product) => void;
};

export default function ProductCard({ product, onAdd }: Props) {
  return (
    <View style={styles.card}>
      <View style={[styles.thumbnail, { backgroundColor: product.color }]}>
        <Text style={styles.emoji}>{product.emoji}</Text>
      </View>

      <Text style={styles.category}>{product.category}</Text>
      <Text style={styles.name} numberOfLines={1}>
        {product.name}
      </Text>

      <View style={styles.footer}>
        <View>
          <Text style={styles.price}>${product.price.toFixed(2)}</Text>
          <Text style={styles.rating}>★ {product.rating.toFixed(1)}</Text>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Agregar ${product.name} al carrito`}
          activeOpacity={0.8}
          style={styles.addButton}
          onPress={() => onAdd(product)}
        >
          <Text style={styles.addButtonText}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 12,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  thumbnail: {
    height: 120,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: {
    fontSize: 52,
  },
  category: {
    marginTop: 10,
    fontSize: 11,
    fontWeight: '600',
    color: '#9CA3AF',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  name: {
    marginTop: 2,
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  footer: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  price: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111827',
  },
  rating: {
    marginTop: 2,
    fontSize: 12,
    color: '#F59E0B',
    fontWeight: '600',
  },
  addButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    marginTop: -2,
  },
});
