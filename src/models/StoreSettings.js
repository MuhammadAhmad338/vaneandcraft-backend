import { Schema, model } from "mongoose";

const storeSettingsSchema = new Schema(
  {
    key: { type: String, default: "store", unique: true },
    storeName: { type: String, default: "Vane & Craft" },
    tagline: { type: String, default: "Handcrafted footwear, made in Pakistan." },
    logo: { url: String, publicId: String, alt: String },
    contactEmail: { type: String, default: "" },
    contactPhone: { type: String, default: "" },
    whatsappNumber: { type: String, default: "" },
    address: { type: String, default: "" },
    social: {
      instagram: { type: String, default: "" },
      facebook: { type: String, default: "" },
      tiktok: String,
      youtube: String,
    },
    shippingFee: { type: Number, default: 250 },
    freeShippingThreshold: { type: Number, default: 7500 },
    returnPolicy: {
      type: String,
      default: "Unworn items in original packaging can be returned within 7 days of delivery for a full refund.",
    },
    exchangePolicy: {
      type: String,
      default: "Free size exchanges within 14 days of delivery, subject to stock availability.",
    },
    deliveryInfo: {
      type: String,
      default: "Delivery in 2–4 working days in major cities and 4–7 working days elsewhere in Pakistan.",
    },
    taxEnabled: { type: Boolean, default: false },
    taxRate: { type: Number, default: 0, min: 0, max: 100 },
    currency: { type: String, default: "PKR", enum: ["PKR"] },
    announcement: {
      enabled: { type: Boolean, default: true },
      text: { type: String, default: "Free delivery across Pakistan on orders over Rs 7,500" },
      link: String,
    },
    lowStockThreshold: { type: Number, default: 5 },
  },
  { timestamps: true },
);

storeSettingsSchema.set("toJSON", {
  versionKey: false,
  transform: (_d, ret) => {
    delete ret.key;
    return ret;
  },
});

export const StoreSettingsModel = model("StoreSettings", storeSettingsSchema);

export async function getSettings() {
  const existing = await StoreSettingsModel.findOne({ key: "store" });
  if (existing) return existing;
  return StoreSettingsModel.create({ key: "store" });
}
