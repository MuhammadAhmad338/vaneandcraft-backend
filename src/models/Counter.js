import { Schema, model } from "mongoose";

const counterSchema = new Schema({ _id: { type: String, required: true }, seq: { type: Number, default: 0 } });
export const CounterModel = model("Counter", counterSchema);

/** Atomic, gap-tolerant sequence generator (e.g. for human-friendly order numbers). */
export async function nextSequence(name) {
  const doc = await CounterModel.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" },
  );
  return doc.seq;
}
