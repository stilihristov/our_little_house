import { hashPin } from "./pin.js";

// Read the existing local setting so the PIN never appears in shell history or process arguments.
try {
  const hash = await hashPin(process.env.PIN?.trim() ?? "");
  console.log("PIN_HASH=" + hash);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
