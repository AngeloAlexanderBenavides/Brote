import * as Location from 'expo-location';
import { Linking, Platform } from 'react-native';

export interface CapturedLocation {
  latitude: string;
  longitude: string;
  label: string | null;
}

export interface GpsAvailability {
  supported: boolean;
  reason?: string;
}

/**
 * Detecta si el entorno actual permite capturar ubicación GPS.
 * En navegadores móviles, Geolocation se bloquea sobre HTTP no seguro (ej. http://192.168.x.x).
 */
export function getGpsAvailability(): GpsAvailability {
  if (Platform.OS === 'web') {
    const isSecure = typeof window !== 'undefined' && Boolean(window.isSecureContext);
    const hasApi = typeof navigator !== 'undefined' && 'geolocation' in navigator;
    if (!hasApi) {
      return {
        supported: false,
        reason: 'Este navegador no ofrece GPS. Puedes escribir el sector o referencia manualmente.',
      };
    }
    if (!isSecure) {
      return {
        supported: false,
        reason:
          'En navegador web el GPS requiere HTTPS. En la app móvil funciona automático; aquí puedes escribir tu sector sin problema.',
      };
    }
  }
  return { supported: true };
}

/**
 * Captura GPS usando expo-location (gratuito, sin Google Maps API ni facturación).
 * Funciona offline para coordenadas; intenta reverse-geocode nativo si hay señal.
 */
export async function captureCurrentLocation(): Promise<CapturedLocation> {
  const availability = getGpsAvailability();
  if (!availability.supported) {
    throw new Error(availability.reason ?? 'GPS no disponible en este entorno.');
  }

  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Permiso de ubicación denegado. Puedes escribir el sector manualmente o activarlo en ajustes.');
  }

  const pos = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });

  const latitude = pos.coords.latitude.toFixed(6);
  const longitude = pos.coords.longitude.toFixed(6);

  let label: string | null = null;
  try {
    const places = await Location.reverseGeocodeAsync({
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
    });
    if (places.length > 0) {
      const p = places[0];
      const parts = [p.district, p.city, p.region].filter(Boolean);
      if (parts.length > 0) {
        label = parts.join(', ');
      }
    }
  } catch {
    // Sin señal o servicio de geocodificación no disponible: se mantienen coordenadas.
  }

  return { latitude, longitude, label };
}

export async function openInOpenStreetMap(latitude: string, longitude: string): Promise<void> {
  const url = `https://www.openstreetmap.org/?mlat=${encodeURIComponent(latitude)}&mlon=${encodeURIComponent(longitude)}#map=16/${encodeURIComponent(latitude)}/${encodeURIComponent(longitude)}`;
  await Linking.openURL(url);
}
