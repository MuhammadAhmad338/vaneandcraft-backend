import { Schema, model } from "mongoose";

const variantSchema = new Schema(
  {
    size: { type: String, required: true, trim: true },
    stock: { type: Number, required: true, min: 0, default: 0 },
    sku: { type: String, trim: true },
  },
  { _id: false },
);

const productSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, default: "" },
    shortDescription: { type: String, trim: true, maxlength: 300 },
    category: { type: Schema.Types.ObjectId, ref: "Category", required: true, index: true },
    images: [{ url: { type: String, required: true }, publicId: String, alt: String, _id: false }],
    price: { type: Number, required: true, min: 0 },
    salePrice: { type: Number, min: 0, default: null },
    variants: { type: [variantSchema], default: [] },
    attributes: [{ name: String, value: String, _id: false }],
    material: { type: String, trim: true },
    isPublished: { type: Boolean, default: false, index: true },
    isFeatured: { type: Boolean, default: false, index: true },
    isNewArrival: { type: Boolean, default: false },
    soldCount: { type: Number, default: 0, index: true },
    ratingAverage: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    // Denormalised: sum of variant stock, kept in sync on save and on stock moves.
    totalStock: { type: Number, default: 0 },
    // Effective price (sale price if set, else regular) for sorting/filtering.
    effectivePrice: { type: Number, default: 0, index: true },
  },
  { timestamps: true },
);

productSchema.index({ name: "text", description: "text", sku: "text", material: "text" });
productSchema.index({ isPublished: 1, category: 1, effectivePrice: 1 });
productSchema.index({ isPublished: 1, createdAt: -1 });
productSchema.index({ "variants.stock": 1 });

productSchema.pre("save", function () {
  this.totalStock = this.variants.reduce((sum, v) => sum + (v.stock ?? 0), 0);
  this.effectivePrice =
    this.salePrice != null && this.salePrice > 0 && this.salePrice < this.price ? this.salePrice : this.price;
});

productSchema.set("toJSON", { versionKey: false });

export const ProductModel = model("Product", productSchema);
