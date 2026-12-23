import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { parseEnv } from "node:util";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const organizationKey = "NEXT_PUBLIC_ORGANIZATION_ID";
const proxyKey = "NEXT_PUBLIC_AUTH_PROXY_CONFIG_ID";
const idPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
export async function configure(proxy, organization, dir, fetchConfig = fetch) {
  const path = resolve(dir, ".env.local");
  const content = existsSync(path) ? readFileSync(path, "utf8") : "";
  const current = parseEnv(content);
  const id = proxy || current[proxyKey];
  if (!idPattern.test(id))
    throw Error(
      "Provide the public Auth Proxy Config ID (UUID) from Turnkey Embedded Wallets.",
    );
  if (organization && !idPattern.test(organization))
    throw Error("Invalid public Organization ID.");
  if (current[proxyKey] && current[proxyKey] !== id)
    throw Error(
      "A different Turnkey configuration is already present. Check the workspace.",
    );
  const response = await fetchConfig(
    "https://authproxy.turnkey.com/v1/wallet_kit_config",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Auth-Proxy-Config-ID": id,
      },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!response.ok)
    throw Error(
      "Turnkey could not validate the configuration (" +
        response.status +
        "). Check that Auth Proxy is enabled.",
    );
  const { organizationId, enabledProviders } = await response.json();
  if (
    !idPattern.test(organizationId) ||
    [organization, current[organizationKey]].some(
      (expected) => expected && expected !== organizationId,
    )
  )
    throw Error("Turnkey organization mismatch. No changes written.");
  if (!Array.isArray(enabledProviders) || !enabledProviders.length)
    throw Error("Enable a sign-in method in Turnkey first.");
  let output = content;
  for (const [name, value] of [
    [organizationKey, organizationId],
    [proxyKey, id],
  ]) {
    if (current[name]) continue;
    const line = name + "=" + value;
    const pattern = new RegExp("^\\s*(?:export\\s+)?" + name + "\\s*=.*$", "m");
    if (pattern.test(output)) output = output.replace(pattern, line);
    else output += (output && !output.endsWith("\n") ? "\n" : "") + line + "\n";
  }
  if (output !== content) {
    const temp = path + "." + randomUUID();
    writeFileSync(temp, output, { mode: 0o600, flag: "wx" });
    renameSync(temp, path);
  }
  return enabledProviders;
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const providers = await configure(
      process.argv[2] || process.env[proxyKey],
      process.argv[3] || process.env[organizationKey],
      fileURLToPath(new URL("../", import.meta.url)),
    );
    console.log(
      "Verified Turnkey configuration. Enabled providers:",
      providers.join(", "),
    );
    console.log(
      "Rebuild and restart Blackbook to apply the public configuration.",
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
