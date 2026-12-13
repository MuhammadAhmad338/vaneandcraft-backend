import { safepayEnabled } from "../config/env.js";
import { getSettings } from "../models/index.js";

export async function publicSettings(_req, res) {
  const s = await getSettings();
  res.json({ ...s.toJSON(), onlinePaymentEnabled: safepayEnabled });
}

export async function updateSettings(req, res) {
  const s = await getSettings();
  if (req.body.logo === null) {
    s.set("logo", undefined);
    delete req.body.logo;
  }
  s.set(req.body);
  await s.save();
  res.json({ ...s.toJSON(), onlinePaymentEnabled: safepayEnabled });
}
