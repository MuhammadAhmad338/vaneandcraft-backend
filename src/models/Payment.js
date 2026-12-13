import { Schema, model } from "mongoose";

const paymentSchema = new Schema(
  {
    order: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    provider: { type: String, enum: ["safepay", "cod"], required: true },
    amount: { type: Number, required: true },
    currency: { type: String, default: "PKR" },
    status: { type: String, enum: ["created", "pending", "paid", "failed", "refunded"], default: "created" },
    // Safepay tracker / beacon token.
    tracker: { type: String, index: true, sparse: true },
    reference: String,
    verifiedAt: Date,
    // Raw verified webhook payloads, kept for audit.
    events: [
      { type: { type: String }, payload: Schema.Types.Mixed, at: { type: Date, default: Date.now }, _id: false },
    ],
  },
  { timestamps: true },
);

export const PaymentModel = model("Payment", paymentSchema);
