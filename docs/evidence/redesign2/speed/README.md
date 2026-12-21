# First visit to the map home: before and after

Production build with the published map data. Lighthouse 'mobile' (its simulated slow phone and 4G), local preview
server, Windows desktop. "With GPU" is the PC's graphics card; "without" draws in software, as a CI runner does.

| Median | Before | After | Before, no GPU (1 run) | After, no GPU (5 runs) |
|---|---|---|---|---|
| Performance | 51 | 99 | 51 | 98 |
| Every run | 55, 51, 50 | 99, 99, 99 | 51 | 98, 99, 98, 98, 98 |
| First paint | 0.76 s | 1.06 s | | 1.06 s |
| Largest paint | 6.3 to 7.4 s | 2.04 s | 7.6 s | 2.04 s |
| Blocking time | 952 to 1347 ms | 81 ms (56 to 84) | 1064 ms | 77 ms (60 to 122) |
| Layout shift | 0.029 | 0 | | 0 |
| Accessibility / best practices / SEO | 100 / 96 / 91 | 100 / 96 / 91 | | 100 / 96 / 91 |

The simulated first paint is 0.3 s later than before because the page now also asks for the picture and the home
screen's files at the start. In the filmed visits below the first paint came earlier (1.0 to 1.3 s, was 1.8 to 2.1 s).

What each step gave (GPU runs, in the order they were made)

| Step | Performance | Largest paint | Blocking time |
|---|---|---|---|
| Baseline | 55, 51, 50 | 6.3 to 7.4 s | 952 to 1347 ms |
| Map picture, rows at first render, later work waits, one language, `latest.json` once | 67 | 3.8 s | 956 ms |
| Shader programs linked beside the page | 87, 85 | | 169, 158 ms |
| Picture in the opening HTML | 87 to 89 | | |
| Script files grouped (62 requests to 27) | 94, 92 | | |
| Live map starts once the picture is on the glass | 99, 98, 99 | 2.03 s | 58 to 104 ms |
| Finished programs taken in while the driver is at rest: no GPU | 87, 96, 77 to 98, 99, 98, 98, 98 | 2.04 s | 184 to 936 ms, now 60 to 122 ms |

Pictures: `<before|after>-<phone|desktop>-<light|dark>-<settled|sheet>.jpg`, frames of a filmed cold visit at
1.6 Mbps and 150 ms round trip (phone 390x844 with the processor slowed four times, desktop 1440x900). `-sheet.jpg` shows
0.5, 1, 1.5, 2, 3, 4 s and settled side by side. On the phone the home is complete at about 2 s (before, the opening
screen was still up at 2 s and the map was blank at 4 s). On the desktop the larger picture arrives between 2 and 3 s.
The live map is at rest at about 9.7 s on the phone (was 13.3) and 13.2 s on the desktop (was 15.7).

`states.jpg`: no map drawing on the device, low-data mode, night, high contrast, double text, a shared map link, no data and offline. The
names ending in "E" show the picture alone, with the map library held back; their neighbours show the live map.

Not tested on a real phone.
