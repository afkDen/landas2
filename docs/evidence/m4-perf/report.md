# Milestone 4 Throttled Mobile Performance Report

Throttled mid-range mobile benchmark measured with [measure.mjs](./measure.mjs) and saved in [perf-throttled.json](./perf-throttled.json).

## Test Conditions

- **Device & browser:** Headless Chromium at `390x844`, `deviceScaleFactor: 2`, `isMobile: true`, `hasTouch: true`.
- **Network throttling (CDP `Network.emulateNetworkConditions`):** `209,715 B/s` (~`1.6 Mbps`) download, `96,000 B/s` (~`750 kbps`) upload, `150 ms` RTT, applied to both the page target and background service-worker / web-worker targets via CDP `Target.setAutoAttach`.
- **CPU throttling (CDP `Emulation.setCPUThrottlingRate`):** `4x` slowdown. WebGL runs on `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)` in headless Chromium.
- **Sample size:** `3` cold trials (fresh incognito `BrowserContext`, empty HTTP and service-worker caches) followed by `3` repeat warm trials (fresh tab in the same `BrowserContext` after service-worker installation and precaching finish).
- **Two real journeys measured per target:**
  1. **Home landing (`/`):** On a first visit, `src/map/HomePage.tsx` keeps interactive `MapLibre` unloaded behind the static preview until the visitor taps the preview or sets `landas.map.seen.v1='1'`. Cold trials measure initial `/` usable state (`Where are you going?` + map preview visible), wait for service-worker activation (`swReadyAtMs`), then click the preview to time wake-to-idle (`wakeToMapIdleMs`). Repeat trials navigate back to `/` with `map.seen='1'` and measure both usable shell and auto-loaded overview `mapReadyMs`.
  2. **Direct Manila street map (`/#16/14.5900/120.9820`):** Measures a direct link or deep-link landing straight into the street-level WebGL Manila view (`[data-testid="map"][data-idle="true"]` + `Manila` area readout) both cold and repeat.

## Target Comparison (`SPEC.md` AC26 & Milestone 4: `< 5.0 s` Cold, `< 2.0 s` Repeat)

| Target & Journey | Phase | `usableHomeMs` (median) | `mapReadyMs` (median) | Transfer (median) | AC26 Usable Status | AC26 Map-Idle Status |
|---|---|---|---|---|---|---|
| **Live** `https://landas2.vercel.app/` (Landing) | Cold (`3` trials) | **2,106.9 ms** | — (`wakeToMapIdleMs`: `2,458.4 ms`) | `329,740 B` | **PASS** (`< 5,000 ms`) | **PASS on tap** (`2.46 s` wake) |
| **Live** `https://landas2.vercel.app/` (Landing) | Repeat (`3` trials) | **248.5 ms** | **2,107.6 ms** | `103 B` (`35` SW hits) | **PASS** (`< 2,000 ms`) | **MISS (+107.6 ms)** |
| **Live** `/#16/14.5900/120.9820` (Manila Street) | Cold (`3` trials) | **2,083.2 ms** | **12,237.6 ms** | `2,200,816 B` | **PASS** (`< 5,000 ms`) | **FAIL (2.45x target)** |
| **Live** `/#16/14.5900/120.9820` (Manila Street) | Repeat (`3` trials) | **253.7 ms** | **7,489.8 ms** | `793,060 B` (`47` SW hits) | **PASS** (`< 2,000 ms`) | **FAIL (3.74x target)** |
| **Local** `http://127.0.0.1:4175/` (Landing) | Cold (`3` trials) | **4,436.9 ms** | — (`wakeToMapIdleMs`: `3,527.9 ms`) | `769,238 B` | **PASS** (`< 5,000 ms`) | **PASS on tap** (`3.53 s` wake) |
| **Local** `http://127.0.0.1:4175/` (Landing) | Repeat (`3` trials) | **256.4 ms** | **2,619.9 ms** | `56,037 B` (`36` SW hits) | **PASS** (`< 2,000 ms`) | **MISS (+619.9 ms)** |
| **Local** `/#16/14.5900/120.9820` (Manila Street) | Cold (`3` trials) | **4,406.7 ms** | **23,172.5 ms** | `4,550,048 B` | **PASS** (`< 5,000 ms`) | **FAIL (4.63x target)** |
| **Local** `/#16/14.5900/120.9820` (Manila Street) | Repeat (`3` trials) | **259.1 ms** | **8,944.7 ms** | `1,566,504 B` (`48` SW hits) | **PASS** (`< 2,000 ms`) | **FAIL (4.47x target)** |

## Detailed Timing & Transfer Summary (Median and Min–Max)

### Live Production (`https://landas2.vercel.app`)

#### Landing (`/`)
- **Cold (`3` trials):**
  - `usableHomeMs`: **2,106.9 ms** (`2,075.4–2,492.2 ms`)
  - `FCP`: **1,656 ms** (`1,648–1,692 ms`) · `LCP`: **2,056 ms** (`2,052–2,084 ms`) · `CLS`: `0`
  - `DOMContentLoaded`: **1,589.3 ms** (`1,581–1,626.2 ms`) · `Load`: **1,907.5 ms** (`1,906.2–1,947 ms`)
  - `swReadyAtMs`: **23,665.8 ms** (`23,664.8–30,756.2 ms`)
  - `wakeToMapIdleMs` (tap preview to interactive map): **2,458.4 ms** (`2,398.2–2,948.1 ms`)
  - `totalTransferBytes`: **329,740 B** (`329,519–331,782 B`; median page `301,321 B`, background `28,453 B`). Trial 1 composition: `appBundle` `204,215 B` (`index-wBlKcdoe.js` `164,812 B`), `fontsSprites` `70,854 B`, `other` `53,157 B`, `dataJson` `1,293 B`.
- **Repeat (`3` trials):**
  - `usableHomeMs`: **248.5 ms** (`241.4–249.8 ms`) · `mapReadyMs`: **2,107.6 ms** (`2,106–2,125.2 ms`)
  - `FCP`: **144 ms** (`140–144 ms`) · `LCP`: **220 ms** (`220–244 ms`) · `CLS`: `0`
  - `DOMContentLoaded`: **70.4 ms** (`69–71.8 ms`) · `Load`: **127 ms** (`126.5–129.1 ms`)
  - `totalTransferBytes`: **103 B** (`102–104 B`; page `0 B`, background `103 B` for `latest.json`, `35` SW cache hits).

#### Manila Street Map (`/#16/14.5900/120.9820`)
- **Cold (`3` trials):**
  - `usableHomeMs`: **2,083.2 ms** (`2,054.6–2,104.8 ms`) · `mapReadyMs`: **12,237.6 ms** (`11,858.9–12,872.1 ms`)
  - `FCP`: **1,680 ms** (`1,644–1,708 ms`) · `LCP`: **2,068 ms** (`2,036–2,084 ms`) · `CLS`: `0.0062`
  - `DOMContentLoaded`: **1,602.9 ms** (`1,577.6–1,639 ms`) · `Load`: **1,913.3 ms** (`1,885.3–1,935.3 ms`)
  - `swReadyAtMs`: **20,553.1 ms** (`20,545.5–20,599.6 ms`)
  - `totalTransferBytes`: **2,200,816 B** (`2,200,450–2,214,404 B`; median page `1,657,635 B`, background `543,080 B`). Trial 1 composition: `pmtiles` `843,142 B`, `mapBundle` `321,309 B` (`style-CZZbNJLR.js` `308,099 B`), `appBundle` `299,746 B`, `voiceClips` `263,009 B`, `fontsSprites` `245,488 B`, `dataJson` `167,636 B`, `other` `73,804 B`, `api` `270 B`.
- **Repeat (`3` trials):**
  - `usableHomeMs`: **253.7 ms** (`252.5–256 ms`) · `mapReadyMs`: **7,489.8 ms** (`7,115.4–7,572 ms`)
  - `FCP`: **144 ms** (`144–144 ms`) · `LCP`: **220 ms** (`220–224 ms`) · `CLS`: `0`
  - `DOMContentLoaded`: **70.9 ms** (`70.5–71 ms`) · `Load`: **130.1 ms** (`129.6–130.6 ms`)
  - `totalTransferBytes`: **793,060 B** (`792,929–793,174 B`; page `0 B`, background `793,060 B`, `47` SW cache hits). Trial 1 composition: `pmtiles` `792,713 B` (`basemap.pmtiles` `206` range slices `176.6–184.3 KB` + `pedestrian.pmtiles` `23.4 KB`), `dataJson` `253 B`, `fontsSprites` `208 B`.

### Local Production Build (`http://127.0.0.1:4175`)

`server/dev/serve.ts` serves static assets uncompressed (for example `index-D5l2Njdn.js` `557,576 B` vs `164,812 B` compressed on Live, `style-CZZbNJLR.js` `1,091,541 B` vs `308,099 B`) and sets `Cache-Control: no-cache` on `/data/*`.

#### Landing (`/`)
- **Cold (`3` trials):**
  - `usableHomeMs`: **4,436.9 ms** (`4,396.5–4,440.9 ms`) · `FCP`: **3,548 ms** (`3,516–3,552 ms`) · `LCP`: **4,280 ms** (`4,248–4,296 ms`) · `DCL`: **3,508.4 ms** (`3,480.3–3,513.2 ms`) · `Load`: **4,135.5 ms** (`4,114.3–4,143.4 ms`) · `swReadyAtMs`: **33,546.2 ms** (`33,529.3–33,563.2 ms`) · `wakeToMapIdleMs`: **3,527.9 ms** (`3,483.9–3,527.9 ms`)
  - `totalTransferBytes`: **769,238 B** (`769,238–769,238 B`; page `732,351 B`, background `36,887 B`).
- **Repeat (`3` trials):**
  - `usableHomeMs`: **256.4 ms** (`250.3–266.5 ms`) · `mapReadyMs`: **2,619.9 ms** (`2,609.7–2,626.1 ms`) · `FCP`: **148 ms** (`140–156 ms`) · `LCP`: **224 ms** (`220–236 ms`) · `DCL`: **72.4 ms** (`71–79.9 ms`) · `Load`: **132.6 ms** (`128–141.8 ms`)
  - `totalTransferBytes`: **56,037 B** (`56,037–56,037 B`; page `0 B`, background `56,037 B` — `55,078 B` `basemap.pmtiles` `206` ranges + `959 B` `latest.json` `404`; `36` SW hits).

#### Manila Street Map (`/#16/14.5900/120.9820`)
- **Cold (`3` trials):**
  - `usableHomeMs`: **4,406.7 ms** (`4,395.9–4,415.5 ms`) · `mapReadyMs`: **23,172.5 ms** (`23,149.8–23,289.1 ms`) · `FCP`: **3,540 ms** (`3,524–3,540 ms`) · `LCP`: **4,288 ms** (`4,272–4,296 ms`) · `DCL`: **3,500.1 ms** (`3,488.3–3,503 ms`) · `Load`: **4,125.6 ms** (`4,123.7–4,130.9 ms`) · `swReadyAtMs`: **26,327.9 ms** (`25,720.4–26,363.8 ms`)
  - `totalTransferBytes`: **4,550,048 B** (`4,550,048–4,560,293 B`; median page `3,625,403 B`, background `924,645 B`). Trial 1 composition: `mapBundle` `1,170,954 B`, `appBundle` `1,093,778 B`, `pmtiles` `860,295 B`, `dataJson` `622,138 B` (`coverage.json` `616,985 B`), `fontsSprites` `344,645 B`, `voiceClips` `275,714 B`, `other` `191,582 B`, `api` `1,187 B`.
- **Repeat (`3` trials):**
  - `usableHomeMs`: **259.1 ms** (`254.5–292.2 ms`) · `mapReadyMs`: **8,944.7 ms** (`8,916.3–9,292.6 ms`) · `FCP`: **148 ms** (`144–164 ms`) · `LCP`: **228 ms** (`224–260 ms`) · `DCL`: **76.2 ms** (`71–83.4 ms`) · `Load`: **134.4 ms** (`130.7–146.8 ms`)
  - `totalTransferBytes`: **1,566,504 B** (`1,566,504–1,566,504 B`; page `0 B`, background `1,566,504 B` — `pmtiles` `860,295 B`, `coverage.json` `616,985 B` raw + `1,918 B`, `fontsSprites` `87,306 B`; `48` SW hits).

## Measured Bottlenecks (Why Interactive Street Map Exceeds AC26)

1. **Uncached `206 Partial Content` PMTiles range requests (`~793 KB` Live / `~860 KB` Local per Manila visit):** When the service worker (`src/sw.ts`) sees an online `/data/*.pmtiles*` request and the area pack is not in OPFS, it passes `fetch(request)` straight to the network. Because `206` responses are not cached in CacheStorage, every repeat street-view reload re-downloads `~793 KB` over `150 ms` RTT / `209 KB/s` (`~4.8 s` pure transfer/round-trips -> **`7.49 s` repeat `mapReadyMs` on Live**).
2. **Cold street-map transfer (`2.20 MB` Live / `4.55 MB` Local):** Direct entry to `#16/14.5900/120.9820` pulls the `style-*.js` map bundle (`308 KB` Brotli / `1.09 MB` raw), `index-*.js` (`165 KB` Brotli / `558 KB` raw), `coverage.json` (`167 KB` compressed / `617 KB` raw), sprites/glyphs (`245 KB` / `345 KB`), voice MP3s (`263 KB` / `276 KB` during SW precache), and `843–860 KB` of PMTiles headers + tile slices concurrently, pushing `mapReadyMs` to **12.24 s** on Live and **23.17 s** locally.
3. **MapLibre + SwiftShader initialization cost on `4x` CPU (`~2.1 s` floor even with `103 B` transfer):** On repeat `/` Landing (Live), the service worker served `35` assets locally with only `103 B` (`latest.json`) over the network, bringing `usableHomeMs` down to **248.5 ms** (`LCP 220 ms`). Even with zero tile downloads, bringing the MapLibre WebGL canvas + style/worker thread to `[data-idle="true"]` under `4x` CPU + software SwiftShader took **2,107.6 ms** (`107.6 ms` above `< 2.0 s`).
4. **Full Workbox precache contention on first visit (`20.6–33.5 s`):** Precaching all `135` build files (`3.68 MB` raw, including `17` `.mp3` guidance clips) saturates Slow 4G when opening the street view immediately.
5. **Local `serve:local` omits compression & sends `Cache-Control: no-cache` on `/data/*`:** Local repeat street-view loads re-download `616,985 B` raw `coverage.json` alongside uncached PMTiles slices (`1.57 MB` total repeat transfer vs `793 KB` on Live).
