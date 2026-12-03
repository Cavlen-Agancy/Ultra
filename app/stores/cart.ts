export interface CartItem {
  productId: string
  slug: string
  nameAr: string
  nameEn: string
  price: number
  coverImage: string | null
  quantity: number
  variantId?: string | null
  variantLabelAr?: string | null
  variantLabelEn?: string | null
}

export const useCartStore = defineStore('cart', {
  state: () => ({
    items: [] as CartItem[],
  }),
  getters: {
    itemCount: state => state.items.reduce((sum, item) => sum + item.quantity, 0),
    totalAmount: state => state.items.reduce((sum, item) => sum + (item.price * item.quantity), 0),
  },
  actions: {
    addItem(product: Omit<CartItem, 'quantity'> & { quantity?: number }) {
      const existing = this.items.find(i => i.productId === product.productId && (i.variantId || null) === (product.variantId || null))
      if (existing) {
        existing.quantity += product.quantity || 1
      }
      else {
        this.items.push({ ...product, quantity: product.quantity || 1 })
      }
    },
    removeItem(productId: string, variantId?: string | null) {
      this.items = this.items.filter(i => !(i.productId === productId && (i.variantId || null) === (variantId || null)))
    },
    updateQuantity(productId: string, quantity: number, variantId?: string | null) {
      const existing = this.items.find(i => i.productId === productId && (i.variantId || null) === (variantId || null))
      if (existing) {
        if (quantity <= 0) this.removeItem(productId, variantId)
        else existing.quantity = quantity
      }
    },
    clearCart() {
      this.items = []
    },
  },
  persist: true,
})
