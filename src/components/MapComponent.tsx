import { MapContainer, TileLayer, Marker, Popup, Polyline, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useState } from 'react';

import { RouteSegment, PivotPoint } from '../types';

// Custom Icons for Source, Destination and User
const sourceIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-blue.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

const destIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

const userIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-green.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

const busPivotIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-blue.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

const metroPivotIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-violet.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

const orangePivotIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-orange.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

interface MapComponentProps {
  sourceCoords: { lat: number; lng: number } | null;
  destCoords: { lat: number; lng: number } | null;
  userCoords: { lat: number; lng: number } | null;
  routePolyline?: [number, number][];
  segments?: RouteSegment[];
  pivotPoints?: (PivotPoint | { lat: number; lng: number; label: string })[];
  isTracking?: boolean;
}

const carIcon = new L.Icon({
  iconUrl: 'https://cdn-icons-png.flaticon.com/512/3202/3202926.png',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

const autoIcon = new L.Icon({
  iconUrl: 'https://cdn-icons-png.flaticon.com/512/2855/2855737.png',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function ChangeView({ center, zoom, bounds }: { center: [number, number], zoom: number, bounds?: L.LatLngBoundsExpression }) {
  const map = useMap();
  useEffect(() => {
    if (bounds) {
      map.fitBounds(bounds, { padding: [50, 50] });
    } else {
      map.setView(center, zoom);
    }
  }, [center, zoom, bounds, map]);
  return null;
}

export const MapComponent = ({ sourceCoords, destCoords, userCoords, routePolyline, segments, pivotPoints, isTracking }: MapComponentProps) => {
  const [mapCenter, setMapCenter] = useState<[number, number]>([12.9716, 77.5946]); // Bangalore
  const [zoom, setZoom] = useState(13);
  const [fleet, setFleet] = useState<{lat: number, lng: number, type: string}[]>([]);

  console.log("SOURCE:", sourceCoords);
  console.log("DEST:", destCoords);
  console.log("PIVOT POINTS:", pivotPoints);

  // Helper for mode styles
  const getModeStyle = (mode: string) => {
    // All modes in the provided image are sleek vibrant teal
    return { color: "#4FD1C5", dashArray: undefined };
  };

  // Simulate moving fleet
  useEffect(() => {
    if (isTracking) {
      setFleet([]);
      return;
    }

    const initialFleet = Array.from({ length: 8 }).map(() => ({
      lat: 12.9716 + (Math.random() - 0.5) * 0.05,
      lng: 77.5946 + (Math.random() - 0.5) * 0.05,
      type: Math.random() > 0.5 ? 'car' : 'auto'
    }));
    setFleet(initialFleet);

    const interval = setInterval(() => {
      setFleet(prev => prev.map(p => ({
        ...p,
        lat: p.lat + (Math.random() - 0.5) * 0.0005,
        lng: p.lng + (Math.random() - 0.5) * 0.0005,
      })));
    }, 3000);

    return () => clearInterval(interval);
  }, [isTracking]);

  useEffect(() => {
    if (userCoords && isTracking) {
      setMapCenter([userCoords.lat, userCoords.lng]);
      setZoom(16);
    } else if (sourceCoords && destCoords && !isTracking) {
      const midLat = (sourceCoords.lat + destCoords.lat) / 2;
      const midLng = (sourceCoords.lng + destCoords.lng) / 2;
      setMapCenter([midLat, midLng]);
      setZoom(12);
    }
  }, [userCoords, sourceCoords, destCoords, isTracking]);

  const bounds: L.LatLngBoundsExpression | undefined = sourceCoords && destCoords 
    ? [
        [sourceCoords.lat, sourceCoords.lng],
        [destCoords.lat, destCoords.lng]
      ] 
    : undefined;

  return (
    <div className="w-full h-full relative z-0 rounded-2xl overflow-hidden border border-white/10 shadow-inner bg-[#f8fafc]">
      <MapContainer 
        center={mapCenter} 
        zoom={zoom} 
        scrollWheelZoom={true}
        style={{ height: "100%", width: "100%", background: "#f8fafc" }}
        zoomControl={false}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        
        <ChangeView center={mapCenter} zoom={zoom} bounds={bounds} />
        
        {fleet.map((f, i) => (
          <Marker 
            key={i} 
            position={[f.lat, f.lng]} 
            icon={f.type === 'car' ? carIcon : autoIcon} 
            opacity={0.6}
          >
            <Popup>
              <div className="text-center">
                <div className="text-[10px] font-bold uppercase tracking-widest text-[#4FD1C5]">Nearby {f.type}</div>
                <div className="text-[8px] opacity-70">En-route to pickup</div>
              </div>
            </Popup>
          </Marker>
        ))}

        {sourceCoords && (
          <Marker position={[sourceCoords.lat, sourceCoords.lng]} icon={sourceIcon}>
            <Popup>Source Location</Popup>
          </Marker>
        )}

        {destCoords && (
          <Marker position={[destCoords.lat, destCoords.lng]} icon={destIcon}>
            <Popup>Destination</Popup>
          </Marker>
        )}

        {userCoords && (
          <>
            <Marker position={[userCoords.lat, userCoords.lng]} icon={userIcon}>
              <Popup>You are here</Popup>
            </Marker>
            <Circle 
              center={[userCoords.lat, userCoords.lng]} 
              radius={100} 
              pathOptions={{ fillColor: '#4FD1C5', color: '#4FD1C5', opacity: 0.1, fillOpacity: 0.1 }} 
            />
          </>
        )}

        {pivotPoints?.length > 0 && pivotPoints.map((p, idx) => {
          // Check if it's the new pivot point format with label or general coordinate
          const isLabelOnly = 'label' in p;
          const label = 'label' in p ? p.label : ('name' in p ? p.name : 'Pivot Point');
          
          return (
            <Marker 
              key={`pivot-${idx}`} 
              position={[p.lat, p.lng]} 
              icon={orangePivotIcon}
            >
              <Popup>
                <div className="text-center">
                  <div className="text-[10px] font-bold uppercase text-primary">Switch Point</div>
                  <div className="font-black text-xs">{label}</div>
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* Render Segmented Routes */}
        {segments && segments.length > 0 ? (
          segments.map((seg, idx) => seg.geometry && (
            <Polyline 
              key={idx}
              positions={seg.geometry}
              {...getModeStyle(seg.mode)}
              weight={7}
              opacity={0.9}
              lineJoin="round"
              lineCap="round"
            />
          ))
        ) : (
          routePolyline && routePolyline.length > 0 && (
            <Polyline 
              positions={routePolyline} 
              color="#4FD1C5" 
              weight={7} 
              opacity={0.9}
              lineJoin="round"
              lineCap="round"
            />
          )
        )}
      </MapContainer>
    </div>
  );
};
