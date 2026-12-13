import { Schema, model } from "mongoose";

const inventoryTransactionSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    size: { type: String, required: true },
    change: { type: Number, required: true },
    stockAfter: { type: Number, required: true },
    reason: {
      type: String,
      enum: [
        "order_placed",
        "order_cancelled",
        "order_returned",
        "payment_failed",
        "manual_adjustment",
        "restock",
        "initial",
      ],
      required: true,
    },
    note: String,
    order: { type: Schema.Types.ObjectId, ref: "Order" },
    by: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

inventoryTransactionSchema.index({ createdAt: -1 });

export const InventoryTransactionModel = model("InventoryTransaction", inventoryTransactionSchema);
