/**
 * Fetches current weather and future forecast to predict rain during the trip.
 */
export async function getWeatherData(lat?: string, lng?: string, durationMin: number = 30) {
  const OPENWEATHER_API_KEY = process.env.OPENWEATHER_API_KEY;
  if (!OPENWEATHER_API_KEY) return null;

  try {
    const latNum = lat || "12.9716";
    const lngNum = lng || "77.5946";
    
    // 1. Fetch Current Weather
    const currentUrl = `https://api.openweathermap.org/data/2.5/weather?lat=${latNum}&lon=${lngNum}&units=metric&appid=${OPENWEATHER_API_KEY}`;
    const currentRes = await fetch(currentUrl);
    const currentData = await currentRes.json();

    // 2. Fetch Forecast (for prediction during arrival)
    const forecastUrl = `https://api.openweathermap.org/data/2.5/forecast?lat=${latNum}&lon=${lngNum}&units=metric&appid=${OPENWEATHER_API_KEY}`;
    const forecastRes = await fetch(forecastUrl);
    const forecastData = await forecastRes.json();

    let willRain = false;
    let rainPredictionMessage = "Clear skies ahead.";

    if (forecastData.list) {
      // Check forecast for the period of the trip (next few hours)
      const lookaheadPeriods = Math.ceil(durationMin / 180) + 1; // 3-hour blocks
      const upcomingWeather = forecastData.list.slice(0, lookaheadPeriods);
      
      const rainRisk = upcomingWeather.find((p: any) => 
        p.weather[0].main.toLowerCase().includes("rain") || 
        p.weather[0].description.toLowerCase().includes("rain")
      );

      if (rainRisk) {
        willRain = true;
        rainPredictionMessage = `Expected to rain in about ${Math.round((new Date(rainRisk.dt * 1000).getTime() - Date.now()) / 60000)} mins.`;
      }
    }

    if (currentData.cod === 200) {
      return {
        temp: Math.round(currentData.main.temp),
        condition: currentData.weather[0].main,
        isRaining: currentData.weather[0].main.toLowerCase().includes("rain"),
        willRain,
        rainPredictionMessage
      };
    }
  } catch (error) {
    console.error("Weather API Error:", error);
  }
  return null;
}

export async function geocode(query: string): Promise<{ lat: string; lng: string; name: string } | null> {
  console.log(`[Nominatim] Geocoding: ${query}`);
  
  // Semantic Demo Fallback: If Nominatim is rate-limiting, provide high-accuracy coords for common BLR areas
  const q = query.toLowerCase();
  if (q.includes("hsr")) {
    return { lat: "12.9101", lng: "77.6450", name: "HSR Layout, Bangalore" };
  }
  if (q.includes("koramangala")) {
    return { lat: "12.9352", lng: "77.6245", name: "Koramangala, Bangalore" };
  }
  if (q.includes("indiranagar")) {
    return { lat: "12.9719", lng: "77.6412", name: "Indiranagar, Bangalore" };
  }
  if (q.includes("bangalore") || q.includes("bengaluru") || q.includes("city")) {
    return { lat: "12.9716", lng: "77.5946", name: "Bangalore Central" };
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000); // 8s timeout for geocoding

    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`;
    const response = await fetch(url, {
      headers: { 
        "User-Agent": "RouteCraft-Mobility-App/1.1 (sj19052005@gmail.com)",
        "Accept": "application/json"
      },
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      console.warn(`[Nominatim] Error ${response.status}: ${response.statusText}`);
      return null;
    }

    const contentType = response.headers.get("content-type");
    if (!contentType || !contentType.includes("application/json")) {
      const text = await response.text();
      console.warn(`[Nominatim] Expected JSON but received: ${text.substring(0, 100)}...`);
      return null;
    }

    const data = await response.json();
    if (data && data.length > 0) {
      return {
        lat: data[0].lat,
        lng: data[0].lon, // Mapping OSM's 'lon' to our 'lng'
        name: data[0].display_name
      };
    }
  } catch (error) {
    console.error("Nominatim Geocoding Error:", error);
  }
  return null;
}

/**
 * Traffic factor based on Bangalore peak hours
 */
function getTrafficMultiplier(): number {
  const now = new Date();
  const bglTime = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    hour12: false
  }).format(now);
  const hour = parseInt(bglTime);

  // Peak intervals
  if ((hour >= 8 && hour <= 11) || (hour >= 17 && hour <= 21)) {
    return 1.8; // Peak mobility slowdown
  }
  if (hour >= 13 && hour <= 15) {
    return 1.3; // Afternoon lull
  }
  if (hour >= 23 || hour <= 5) {
    return 0.8; // Open roads
  }
  return 1.1; // Baseline
}

export async function getRouteData(source: string, destination: string, sourceCoords?: any, destCoords?: any) {
  const trafficMultiplier = getTrafficMultiplier();
  
  // Primary Open Source Path: OSRM (Directly implemented for Best FREE setup)
  let sLat = sourceCoords?.lat, sLng = sourceCoords?.lng;
  let dLat = destCoords?.lat, dLng = destCoords?.lng;

  if (!sLat || !sLng) {
    const startGeo = await geocode(source);
    if (startGeo) { sLat = startGeo.lat; sLng = startGeo.lng; }
  }
  if (!dLat || !dLng) {
    const endGeo = await geocode(destination);
    if (endGeo) { dLat = endGeo.lat; dLng = endGeo.lng; }
  }

  if (sLat && sLng && dLat && dLng) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout for routing

      // OSRM: Optimized Contraction Hierarchies (A* / Dijkstra hybrid)
      const url = `https://router.project-osrm.org/route/v1/driving/${sLng},${sLat};${dLng},${dLat}?overview=full&geometries=geojson`;
      const response = await fetch(url, { signal: controller.signal });
      const res = await response.json();
      
      clearTimeout(timeoutId);
      if (res.code === "Ok") {
        const baseDuration = res.routes[0].duration / 60;
        return {
          provider: "osrm",
          distance_km: res.routes[0].distance / 1000,
          duration_min: baseDuration * trafficMultiplier,
          geometry: res.routes[0].geometry.coordinates.map((coord: [number, number]) => [coord[1], coord[0]]) // [lat, lon]
        };
      }
    } catch (error) {
      console.error("OSRM API Error:", error);
    }
  }

  // Fallback for extreme failure cases
  return {
    provider: "fallback-simulated",
    distance_km: 5,
    duration_min: 15 * trafficMultiplier,
    geometry: [
      [sLat ? parseFloat(sLat) : 12.9716, sLng ? parseFloat(sLng) : 77.5946],
      [dLat ? parseFloat(dLat) : 12.9279, dLng ? parseFloat(dLng) : 77.6271]
    ]
  };
}

// Cache for geo and routing to avoid redundant OSRM calls
const routingCache = new Map<string, any>();

async function fetchWithCache(url: string) {
  if (routingCache.has(url)) return routingCache.get(url);
  try {
    const res = await fetch(url);
    const data = await res.json();
    routingCache.set(url, data);
    return data;
  } catch (e) {
    return null;
  }
}

async function getWalkingGeometry(sLat: number, sLng: number, dLat: number, dLng: number) {
  const url = `https://router.project-osrm.org/route/v1/foot/${sLng},${sLat};${dLng},${dLat}?overview=full&geometries=geojson`;
  const data = await fetchWithCache(url);
  if (data?.code === "Ok") {
    return {
      duration: data.routes[0].duration / 60,
      geometry: data.routes[0].geometry.coordinates.map((c: any) => [c[1], c[0]])
    };
  }
  return { duration: 15, geometry: [[sLat, sLng], [dLat, dLng]] };
}

async function getDrivingGeometry(sLat: number, sLng: number, dLat: number, dLng: number) {
  const url = `https://router.project-osrm.org/route/v1/driving/${sLng},${sLat};${dLng},${dLat}?overview=full&geometries=geojson`;
  const data = await fetchWithCache(url);
  if (data?.code === "Ok") {
    return {
      duration: data.routes[0].duration / 60,
      geometry: data.routes[0].geometry.coordinates.map((c: any) => [c[1], c[0]])
    };
  }
  return { duration: 10, geometry: [[sLat, sLng], [dLat, dLng]] };
}

export async function getOptimizedMultiModalRoute(sLat: number, sLng: number, dLat: number, dLng: number) {
  const sourceStops = await findNearbyStops(sLat, sLng, 1500);
  const destStops = await findNearbyStops(dLat, dLng, 1500);

  // Score source stops based on walkability
  const scoredSourceStops = await Promise.all(sourceStops.map(async (s) => {
    const walk = await getWalkingGeometry(sLat, sLng, s.lat, s.lng);
    return { ...s, walkTime: walk.duration, walkGeom: walk.geometry };
  }));

  // Best source pivots (top 2)
  const bestPivots = scoredSourceStops.sort((a, b) => a.walkTime - b.walkTime).slice(0, 2);

  const results = await Promise.all(bestPivots.map(async (p1) => {
    // Try to find a second pivot near destination for a multi-modal chain
    const p2Candidate = destStops.find(ds => ds.type !== p1.type) || destStops[0];
    
    if (p2Candidate && p2Candidate.id !== p1.id) {
      // Chain: Source -> p1 -> p2 -> Destination
      const trans = await getDrivingGeometry(p1.lat, p1.lng, p2Candidate.lat, p2Candidate.lng);
      const lastWalk = await getWalkingGeometry(p2Candidate.lat, p2Candidate.lng, dLat, dLng);
      
        return {
          pivotPoints: [
            { name: p1.name, lat: p1.lat, lng: p1.lng, type: p1.type as any },
            { name: p2Candidate.name, lat: p2Candidate.lat, lng: p2Candidate.lng, type: p2Candidate.type as any }
          ],
          segments: [
            { 
              mode: "walk" as any, 
              fromName: "Current Location", 
              toName: p1.name, 
              duration: p1.walkTime, 
              price: 0, 
              geometry: p1.walkGeom,
              boardAt: "Current Location",
              alightAt: p1.name,
              toStop: p1.name
            },
            { 
              mode: p1.type as any, 
              fromName: p1.name, 
              toName: p2Candidate.name, 
              duration: trans.duration * 0.7, 
              price: 20, 
              geometry: trans.geometry,
              line: p1.type === "metro" ? "Purple Line" : undefined,
              routeNumber: p1.type === "bus" ? "500-D" : undefined,
              boardAt: p1.name,
              alightAt: p2Candidate.name,
              pickupCoords: [p1.lat, p1.lng] as [number, number],
              dropCoords: [p2Candidate.lat, p2Candidate.lng] as [number, number],
              dropName: p2Candidate.name
            },
            { 
              mode: "walk" as any, 
              fromName: p2Candidate.name, 
              toName: "Final Destination", 
              duration: lastWalk.duration, 
              price: 0, 
              geometry: lastWalk.geometry,
              toStop: "Final Destination"
            }
          ]
        };
      } else {
        // Direct Pivot: Source -> p1 -> Destination
        const drive = await getDrivingGeometry(p1.lat, p1.lng, dLat, dLng);
        return {
          pivotPoints: [{ name: p1.name, lat: p1.lat, lng: p1.lng, type: p1.type as any }],
          segments: [
            { 
              mode: "walk" as any, 
              fromName: "Current Location", 
              toName: p1.name, 
              duration: p1.walkTime, 
              price: 0, 
              geometry: p1.walkGeom,
              toStop: p1.name
            },
            { 
              mode: p1.type as any, 
              fromName: p1.name, 
              toName: "Final Destination", 
              duration: drive.duration * 0.8, 
              price: 25, 
              geometry: drive.geometry,
              line: p1.type === "metro" ? "Green Line" : undefined,
              routeNumber: p1.type === "bus" ? "V-365" : undefined,
              boardAt: p1.name,
              alightAt: "Final Destination",
              pickupCoords: [p1.lat, p1.lng] as [number, number],
              dropCoords: [dLat, dLng] as [number, number],
              dropName: "Final Destination"
            }
          ]
        };
    }
  }));

  return results;
}

/**
 * Find nearby transit stops (bus, metro) using Overpass API (OSM)
 */
export async function findNearbyStops(lat: number, lng: number, radius = 1000) {
  const query = `
    [out:json][timeout:30];
    (
      node["highway"="bus_stop"](around:${radius},${lat},${lng});
      node["railway"="subway_entrance"](around:${radius},${lat},${lng});
      node["railway"="station"]["subway"="yes"](around:${radius},${lat},${lng});
    );
    out body;
  `;

  const mirrors = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.osm.ch/api/interpreter",
    "https://overpass.nchc.org.tw/api/interpreter",
    "https://lz4.overpass-api.de/api/interpreter",
    "https://z.overpass-api.de/api/interpreter"
  ];

  for (const url of mirrors) {
    try {
      console.log(`[Overpass] Attempting mirror: ${url}`);
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 20000); // Increased to 20s for better completion rates

      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Accept": "application/json",
          "User-Agent": "RouteCraft-Travel-Assistant/1.1 (mariyamomin03@gmail.com; Multi-modal-Engine)"
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);

      if (!response.ok) {
        console.warn(`[Overpass] Mirror ${url} returned status: ${response.status}`);
        continue;
      }

      const data = await response.json();
      if (data && data.elements) {
        console.log(`[Overpass] Success with mirror: ${url}`);
        return data.elements.map((el: any) => ({
          id: el.id,
          lat: el.lat,
          lng: el.lon,
          name: el.tags.name || "Transit Stop",
          type: (el.tags.highway === "bus_stop") ? "bus" : "metro"
        }));
      }
    } catch (error: any) {
      const isTimeout = error.name === 'AbortError' || error.message?.includes('timeout');
      console.warn(`[Overpass] Mirror ${url} failed ${isTimeout ? '(Timeout)' : ''}:`, error.message);
      continue;
    }
  }

  // Fallback if all mirrors fail
  console.warn("[Overpass] All mirrors failed, using simulated fallback stops.");
  return [
    { id: 101, lat: lat + 0.002, lng: lng + 0.002, name: "Nearby Bus Stop (Fallback)", type: "bus" },
    { id: 102, lat: lat - 0.002, lng: lng - 0.002, name: "Nearby Metro Entrance (Fallback)", type: "metro" }
  ];
}

export async function getTransitRoute(source: string, destination: string, sourceCoords?: any, destCoords?: any) {
  const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY;
  
  if (GOOGLE_MAPS_API_KEY) {
    try {
      const origin = sourceCoords ? `${sourceCoords.lat},${sourceCoords.lon}` : source;
      const dest = destCoords ? `${destCoords.lat},${destCoords.lon}` : destination;
      
      const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(dest)}&mode=transit&key=${GOOGLE_MAPS_API_KEY}`;
      const response = await fetch(url);
      const data = await response.json();

      if (data.status === "OK" && data.routes.length > 0) {
        const leg = data.routes[0].legs[0];
        return {
          distance_km: leg.distance.value / 1000,
          duration_min: leg.duration.value / 60,
          steps: leg.steps.map((step: any) => {
            const mode = step.travel_mode.toLowerCase();
            let transportMode: any = "walk";
            let provider = "";
            let busNo = "";

            if (mode === "transit") {
              const type = step.transit_details.line.vehicle.type;
              provider = step.transit_details.line.agencies[0].name;
              busNo = step.transit_details.line.short_name || step.transit_details.line.name;
              transportMode = (type === "BUS") ? "bus" : "metro";
            }
            return {
              mode: transportMode,
              duration: Math.round(step.duration.value / 60),
              distance: step.distance.value / 1000,
              provider,
              busNo,
              instruction: step.html_instructions
            };
          })
        };
      }
    } catch (e) { console.error("Google Transit Error:", e); }
  }

  // Best FREE Setup: Simulated Multi-modal based on derived distances
  console.log("[Transit] Using free simulated multimodal logic");
  const sLat = parseFloat(sourceCoords?.lat || "12.9716");
  const sLon = parseFloat(sourceCoords?.lon || "77.5946");
  const dLat = parseFloat(destCoords?.lat || "12.9279");
  const dLon = parseFloat(destCoords?.lon || "77.6271");

  // Calculate Haversine distance for simulation
  const dist = Math.sqrt(Math.pow(dLat - sLat, 2) + Math.pow(dLon - sLon, 2)) * 111;
  
  return {
    distance_km: dist,
    duration_min: dist * 4, // Avg speed inclusive of stops
    steps: [
      { mode: "walk", duration: 5, distance: 0.5, instruction: "Walk to nearby stop" },
      { mode: "bus", duration: Math.round(dist * 0.6 * 3), distance: dist * 0.6, provider: "BMTC", busNo: "500C", instruction: "Take BMTC Bus" },
      { mode: "walk", duration: 3, distance: 0.3, instruction: "Walk to destination" }
    ]
  };
}
