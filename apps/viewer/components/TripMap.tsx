"use client";

import { useEffect, useRef, useState } from "react";
import type { Coordinates } from "../../../packages/contracts/src/trip";
import styles from "./TripMap.module.css";

interface TripMapProps {
  origin: Coordinates;
  destination: Coordinates;
  currentPosition: Coordinates | null;
}

interface MapPoint {
  x: number;
  y: number;
}

interface GoogleMapInstance {
  setCenter(center: { lat: number; lng: number }): void;
  fitBounds(bounds: GoogleLatLngBounds, padding?: number): void;
}

interface GoogleLatLngBounds {
  extend(point: { lat: number; lng: number }): void;
}

interface GoogleMapMarker {
  setMap(map: GoogleMapInstance | null): void;
  setPosition(position: { lat: number; lng: number }): void;
  setTitle(title: string): void;
}

interface GoogleMapPolyline {
  setMap(map: GoogleMapInstance | null): void;
  setPath(path: { lat: number; lng: number }[]): void;
}

interface GoogleMapElements {
  origin: GoogleMapMarker;
  destination: GoogleMapMarker;
  currentPosition: GoogleMapMarker | null;
  route: GoogleMapPolyline;
}

interface GoogleMapsApi {
  maps: {
    Map: new (
      element: HTMLElement,
      options: {
        center: { lat: number; lng: number };
        zoom: number;
        mapTypeId: string;
        disableDefaultUI: boolean;
        gestureHandling: string;
      },
    ) => GoogleMapInstance;
    Marker: new (options: {
      map: GoogleMapInstance;
      position: { lat: number; lng: number };
      title: string;
      label: string;
    }) => GoogleMapMarker;
    Polyline: new (options: {
      map: GoogleMapInstance;
      path: { lat: number; lng: number }[];
      strokeColor: string;
      strokeOpacity: number;
      strokeWeight: number;
    }) => GoogleMapPolyline;
    LatLngBounds: new () => GoogleLatLngBounds;
    MapTypeId: { ROADMAP: string };
  };
}

declare global {
  interface Window {
    google?: GoogleMapsApi;
  }
}

let googleMapsApiPromise: Promise<GoogleMapsApi | null> | null = null;

function loadGoogleMapsApi(apiKey: string): Promise<GoogleMapsApi | null> {
  if (window.google) {
    return Promise.resolve(window.google);
  }
  if (!googleMapsApiPromise) {
    googleMapsApiPromise = new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
      script.async = true;
      script.defer = true;
      script.referrerPolicy = "origin";
      script.dataset.liveTripMaps = "true";
      script.onload = () => resolve(window.google ?? null);
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
  }
  return googleMapsApiPromise;
}

function projectPoints(
  origin: Coordinates,
  destination: Coordinates,
  currentPosition: Coordinates | null,
): { origin: MapPoint; destination: MapPoint; currentPosition: MapPoint | null } {
  const coordinates = currentPosition
    ? [origin, destination, currentPosition]
    : [origin, destination];
  const longitudes = coordinates.map((point) => point.longitude);
  const latitudes = coordinates.map((point) => point.latitude);
  const minLongitude = Math.min(...longitudes);
  const maxLongitude = Math.max(...longitudes);
  const minLatitude = Math.min(...latitudes);
  const maxLatitude = Math.max(...latitudes);
  const longitudeRange = Math.max(maxLongitude - minLongitude, 0.0001);
  const latitudeRange = Math.max(maxLatitude - minLatitude, 0.0001);
  const project = (point: Coordinates): MapPoint => ({
    x: 90 + ((point.longitude - minLongitude) / longitudeRange) * 820,
    y: 60 + ((maxLatitude - point.latitude) / latitudeRange) * 380,
  });

  return {
    origin: project(origin),
    destination: project(destination),
    currentPosition: currentPosition ? project(currentPosition) : null,
  };
}

function toLatLng(point: Coordinates) {
  return { lat: point.latitude, lng: point.longitude };
}

export function TripMap({ origin, destination, currentPosition }: TripMapProps) {
  const mapElement = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<GoogleMapInstance | null>(null);
  const mapElements = useRef<GoogleMapElements | null>(null);
  const [googleMapReady, setGoogleMapReady] = useState(false);
  const projected = projectPoints(origin, destination, currentPosition);
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  useEffect(() => {
    if (!apiKey || !mapElement.current) {
      setGoogleMapReady(false);
      return;
    }

    let cancelled = false;
    void loadGoogleMapsApi(apiKey).then((maps) => {
      if (cancelled || !maps || !mapElement.current) return;
      const map = new maps.maps.Map(mapElement.current, {
        center: toLatLng(origin),
        zoom: 13,
        mapTypeId: maps.maps.MapTypeId.ROADMAP,
        disableDefaultUI: true,
        gestureHandling: "cooperative",
      });
      const originMarker = new maps.maps.Marker({
        map,
        position: toLatLng(origin),
        title: "Origin",
        label: "O",
      });
      const destinationMarker = new maps.maps.Marker({
        map,
        position: toLatLng(destination),
        title: "Destination",
        label: "D",
      });
      const route = new maps.maps.Polyline({
        map,
        path: [toLatLng(origin), toLatLng(destination)],
        strokeColor: "#176b5b",
        strokeOpacity: 0.7,
        strokeWeight: 3,
      });
      mapInstance.current = map;
      mapElements.current = {
        origin: originMarker,
        destination: destinationMarker,
        currentPosition: null,
        route,
      };
      setGoogleMapReady(true);
    });

    return () => {
      cancelled = true;
      mapElements.current?.origin.setMap(null);
      mapElements.current?.destination.setMap(null);
      mapElements.current?.currentPosition?.setMap(null);
      mapElements.current?.route.setMap(null);
      mapElements.current = null;
      mapInstance.current = null;
      setGoogleMapReady(false);
    };
  }, [apiKey]);

  useEffect(() => {
    const map = mapInstance.current;
    const elements = mapElements.current;
    if (!map || !elements) return;

    map.setCenter(toLatLng(currentPosition ?? origin));
    elements.origin.setPosition(toLatLng(origin));
    elements.destination.setPosition(toLatLng(destination));
    elements.route.setPath([toLatLng(origin), toLatLng(destination)]);
    const maps = window.google;
    if (!maps) return;
    const bounds = new maps.maps.LatLngBounds();
    bounds.extend(toLatLng(origin));
    bounds.extend(toLatLng(destination));
    if (currentPosition) {
      if (!elements.currentPosition) {
        elements.currentPosition = new maps.maps.Marker({
          map,
          position: toLatLng(currentPosition),
          title: "Current position",
          label: "•",
        });
      } else {
        elements.currentPosition.setPosition(toLatLng(currentPosition));
        elements.currentPosition.setMap(map);
      }
      bounds.extend(toLatLng(currentPosition));
    } else {
      elements.currentPosition?.setPosition(toLatLng(origin));
      elements.currentPosition?.setMap(null);
    }
    map.fitBounds(bounds, 48);
  }, [
    currentPosition?.latitude,
    currentPosition?.longitude,
    destination.latitude,
    destination.longitude,
    googleMapReady,
    origin.latitude,
    origin.longitude,
  ]);

  const points = [
    `${projected.origin.x},${projected.origin.y}`,
    `${projected.destination.x},${projected.destination.y}`,
  ];
  if (projected.currentPosition) {
    points.splice(1, 0, `${projected.currentPosition.x},${projected.currentPosition.y}`);
  }

  return (
    <section className={styles.mapSection} aria-label="Shared trip map">
      <div className={styles.mapFrame} data-testid="trip-map">
        <svg
          className={`${styles.fallbackMap} ${googleMapReady ? styles.fallbackMapHidden : ""}`}
          viewBox="0 0 1000 500"
          role="img"
          aria-label="Map showing origin, destination, and only a fresh current position"
        >
          <rect width="1000" height="500" fill="#eaf1ea" />
          <path
            d="M-30 118 C154 155 258 72 434 110 S740 191 1030 91 M-20 354 C150 288 290 400 474 328 S770 257 1040 370"
            fill="none"
            stroke="#d4e0d5"
            strokeWidth="28"
          />
          <path
            d="M80 0 C166 126 186 246 102 520 M490 -20 C430 132 541 304 470 520 M840 -20 C770 130 900 322 812 520"
            fill="none"
            stroke="#d9e3ea"
            strokeWidth="34"
          />
          <path
            d="M-20 224 C172 244 264 196 428 235 S753 300 1020 219 M-20 438 C205 371 291 462 536 397 S791 363 1010 437"
            fill="none"
            stroke="#ffffff"
            strokeWidth="11"
          />
          <polyline
            points={points.join(" ")}
            fill="none"
            stroke="#176b5b"
            strokeDasharray="12 10"
            strokeWidth="7"
          />
          <g
            data-testid="origin-marker"
            data-latitude={origin.latitude}
            data-longitude={origin.longitude}
          >
            <circle cx={projected.origin.x} cy={projected.origin.y} r="23" fill="#1e7665" />
            <text x={projected.origin.x} y={projected.origin.y + 7} textAnchor="middle" fill="white">
              O
            </text>
          </g>
          <g
            data-testid="destination-marker"
            data-latitude={destination.latitude}
            data-longitude={destination.longitude}
          >
            <circle
              cx={projected.destination.x}
              cy={projected.destination.y}
              r="23"
              fill="#a45137"
            />
            <text
              x={projected.destination.x}
              y={projected.destination.y + 7}
              textAnchor="middle"
              fill="white"
            >
              D
            </text>
          </g>
          {currentPosition && projected.currentPosition && (
            <g
              data-testid="current-position-marker"
              data-latitude={currentPosition.latitude}
              data-longitude={currentPosition.longitude}
            >
              <circle
                cx={projected.currentPosition.x}
                cy={projected.currentPosition.y}
                r="15"
                fill="#2458b8"
                stroke="white"
                strokeWidth="5"
              />
            </g>
          )}
        </svg>
        {apiKey && (
          <div
            ref={mapElement}
            className={styles.googleMap}
            role="img"
            aria-label="Google map of the shared trip"
          />
        )}
      </div>
      <div className={styles.mapLegend} aria-label="Map locations">
        <span><i className={styles.originSwatch} aria-hidden="true" />Origin</span>
        <span><i className={styles.destinationSwatch} aria-hidden="true" />Destination</span>
        {currentPosition && (
          <span><i className={styles.positionSwatch} aria-hidden="true" />Current position</span>
        )}
      </div>
    </section>
  );
}
