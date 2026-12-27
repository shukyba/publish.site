/** @type {import('next').NextConfig} */
// Only prefix assets for production builds (deployed under www.cliposts.com/publish).
// Local `next dev` must serve at the root, so the prefix stays empty unless overridden.
const assetPrefix =
  process.env.NEXT_PUBLIC_ASSET_PREFIX ?? (process.env.NODE_ENV === "production" ? "/publish" : "");

const nextConfig = {
  ...(assetPrefix ? { assetPrefix } : {}),
  // Next 16 blocks dev assets and HMR requested from origins it does not recognize.
  // Without this, opening the dev server by LAN IP loads HTML but never hydrates,
  // so buttons (e.g. "Generate campaign") do nothing.
  allowedDevOrigins: ["192.168.1.71"],
};

export default nextConfig;
