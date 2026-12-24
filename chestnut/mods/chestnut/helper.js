// Runs helper.cjs (with Node) and gives back its JSON. See helper.cjs for the jobs it does.

import { exec, appHome } from "herdr";

export async function helper(args, timeout = 60000) {
  let r;
  try {
    r = await exec("node", [`${appHome()}/mods/chestnut/helper.cjs`, ...args], { timeout });
  } catch (e) {
    throw new Error(/not found|cannot start/i.test(String(e)) ? "This needs Node.js, which Herdr couldn't find." : String(e?.message ?? e));
  }
  if (r.code !== 0) throw new Error(r.stderr.trim().slice(0, 300) || "The helper failed.");
  return JSON.parse(r.stdout);
}
