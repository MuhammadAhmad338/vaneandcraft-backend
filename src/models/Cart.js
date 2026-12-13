import { Schema, model } from "mongoose";

const cartSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    items: [
      {
        product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
        size: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1, max: 20 },
        _id: false,
      },
    ],
    couponCode: String,
  },
  { timestamps: true },
);

export const CartModel = model("Cart", cartSchema);
