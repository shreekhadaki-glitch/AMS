import { useEffect, useRef } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';

interface GeoCoords {
  lat: number;
  lng: number;
}

interface GeoSessionMapProps {
  center: GeoCoords;
  radiusMeters: number;
  studentLocation?: GeoCoords | null;
  studentInside?: boolean | null;
  interactive?: boolean;
  onChangeCenter?: (next: GeoCoords) => void;
  heightClass?: string;
}

function GeofenceCircleOverlay({
  center,
  radiusMeters,
  strokeColor,
  fillColor,
}: {
  center: GeoCoords;
  radiusMeters: number;
  strokeColor: string;
  fillColor: string;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const circleRef = useRef<google.maps.Circle | null>(null);

  useEffect(() => {
    if (!map || !mapsLib) return;

    if (!circleRef.current) {
      circleRef.current = new mapsLib.Circle({
        map,
        center,
        radius: radiusMeters,
        strokeColor,
        strokeOpacity: 0.85,
        strokeWeight: 2,
        fillColor,
        fillOpacity: 0.2,
        clickable: false,
      });
    } else {
      circleRef.current.setCenter(center);
      circleRef.current.setRadius(radiusMeters);
      circleRef.current.setOptions({ strokeColor, fillColor });
    }
  }, [map, mapsLib, center.lat, center.lng, radiusMeters, strokeColor, fillColor]);

  useEffect(() => {
    return () => {
      if (circleRef.current) {
        circleRef.current.setMap(null);
        circleRef.current = null;
      }
    };
  }, []);

  return null;
}

function MapPanController({ center }: { center: GeoCoords }) {
  const map = useMap();
  const lastPanRef = useRef<string>('');

  useEffect(() => {
    if (!map) return;
    const key = `${center.lat.toFixed(5)},${center.lng.toFixed(5)}`;
    if (lastPanRef.current && lastPanRef.current !== key) {
      map.panTo(center);
    }
    lastPanRef.current = key;
  }, [map, center.lat, center.lng]);

  return null;
}

export function GeoSessionMap({
  center,
  radiusMeters,
  studentLocation = null,
  studentInside = null,
  interactive = false,
  onChangeCenter,
  heightClass = 'h-72',
}: GeoSessionMapProps) {
  const strokeColor =
    studentInside === true
      ? '#059669'
      : studentInside === false
        ? '#E11D48'
        : '#0D9488';
  const fillColor =
    studentInside === true
      ? '#10B981'
      : studentInside === false
        ? '#F43F5E'
        : '#14B8A6';

  return (
    <div className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-slate-200 bg-slate-100`}>
      <GoogleMap
        defaultCenter={center}
        defaultZoom={radiusMeters >= 1000 ? 14 : radiusMeters >= 300 ? 15 : 17}
        mapId="DEMO_MAP_ID"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        gestureHandling="greedy"
        disableDefaultUI={false}
        mapTypeControl={false}
        streetViewControl={false}
        fullscreenControl={false}
        onClick={(e) => {
          if (!interactive || !onChangeCenter) return;
          const latLng = e.detail.latLng;
          if (!latLng) return;
          onChangeCenter({
            lat: Number(latLng.lat.toFixed(6)),
            lng: Number(latLng.lng.toFixed(6)),
          });
        }}
        style={{ width: '100%', height: '100%' }}
      >
        <MapPanController center={center} />
        <GeofenceCircleOverlay
          center={center}
          radiusMeters={radiusMeters}
          strokeColor={strokeColor}
          fillColor={fillColor}
        />

        <AdvancedMarker
          position={center}
          title={interactive ? 'Drag or click map to move session center' : 'Session attendance location'}
          draggable={interactive}
          onDragEnd={(e) => {
            if (!interactive || !onChangeCenter || !e.latLng) return;
            onChangeCenter({
              lat: Number(e.latLng.lat().toFixed(6)),
              lng: Number(e.latLng.lng().toFixed(6)),
            });
          }}
        >
          <Pin
            background={strokeColor}
            borderColor="#FFFFFF"
            glyphColor="#FFFFFF"
          />
        </AdvancedMarker>

        {studentLocation && (
          <AdvancedMarker
            position={studentLocation}
            title="Your current GPS location"
          >
            <div className="w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-md" />
          </AdvancedMarker>
        )}
      </GoogleMap>
    </div>
  );
}
