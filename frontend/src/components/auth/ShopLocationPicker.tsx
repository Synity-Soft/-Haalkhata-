import { useEffect, useRef, useState } from 'react'
import type * as LeafletTypes from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LocateFixed, MapPin, Navigation, Info, AlertCircle, CheckCircle2 } from 'lucide-react'
import { DHAKA_PILOT_ZONES } from '@/lib/locations'
import {
  BD_DISTRICTS,
  DHAKA_ZONE_CENTROIDS,
  DISTRICT_CENTROIDS,
  inferLocationFromCoordinates,
} from '@/lib/authRegistration'
import { cn } from '@/lib/utils'

export type LocationMethodMode = 'gps' | 'map' | 'manual'
export type GpsState = 'idle' | 'loading' | 'success' | 'denied' | 'unavailable'

export interface ShopLocationPickerProps {
  lang: 'bn' | 'en'
  district: string
  zoneId: string
  area: string
  streetAddress: string
  coords: { lat: number; lng: number } | null
  onDistrictChange: (district: string) => void
  onZoneChange: (zoneId: string) => void
  onAreaChange: (area: string) => void
  onStreetAddressChange: (address: string) => void
  onCoordsChange: (coords: { lat: number; lng: number } | null) => void
}

interface LeafletInteractiveMapProps {
  lat: number
  lng: number
  lang: 'bn' | 'en'
  onSelect: (lat: number, lng: number) => void
}

function LeafletInteractiveMap({ lat, lng, lang, onSelect }: LeafletInteractiveMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LeafletTypes.Map | null>(null)
  const markerRef = useRef<LeafletTypes.Marker | null>(null)
  const onSelectRef = useRef(onSelect)
  const [tileIssue, setTileIssue] = useState(false)

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  useEffect(() => {
    const el = containerRef.current
    if (!el || mapRef.current) return
    let disposed = false

    void import('leaflet').then((mod) => {
      if (disposed || !containerRef.current) return
      const L = mod.default

      const map = L.map(containerRef.current, {
        center: [lat, lng],
        zoom: 13,
        zoomControl: true,
        attributionControl: true,
      })

      const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      })
      tileLayer.on('tileerror', () => {
        setTileIssue(true)
      })
      tileLayer.addTo(map)

      const pinIcon = L.divIcon({
        className: 'hk-shop-map-pin',
        html: '<div style="width:24px;height:24px;border-radius:9999px;background:#D9AD35;border:3px solid #382719;box-shadow:0 4px 12px rgba(0,0,0,0.35);cursor:grab;"></div>',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      })

      const marker = L.marker([lat, lng], { icon: pinIcon, draggable: true }).addTo(map)

      marker.on('dragend', () => {
        const pos = marker.getLatLng()
        onSelectRef.current(Number(pos.lat.toFixed(5)), Number(pos.lng.toFixed(5)))
      })

      map.on('click', (e: LeafletTypes.LeafletMouseEvent) => {
        const nextLat = Number(e.latlng.lat.toFixed(5))
        const nextLng = Number(e.latlng.lng.toFixed(5))
        marker.setLatLng([nextLat, nextLng])
        onSelectRef.current(nextLat, nextLng)
      })

      mapRef.current = map
      markerRef.current = marker
      setTimeout(() => map.invalidateSize(), 200)
    })

    return () => {
      disposed = true
      mapRef.current?.remove()
      mapRef.current = null
      markerRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const marker = markerRef.current
    if (map && marker) {
      marker.setLatLng([lat, lng])
      map.panTo([lat, lng], { animate: true })
    }
  }, [lat, lng])

  return (
    <div className="space-y-2">
      <div className="relative rounded-hk-md overflow-hidden border border-hk-border shadow-hk-sm bg-hk-surface2">
        <div ref={containerRef} className="w-full h-56 z-0" />
      </div>
      {tileIssue && (
        <p className="text-[11px] text-hk-warning px-2.5 py-1.5 rounded-hk-sm bg-hk-warning-soft border border-hk-warning/30">
          {lang === 'bn'
            ? 'ম্যাপ টাইল লোড করতে সমস্যা হয়েছে, তবে ম্যাপে ক্লিক করে পিন বসাতে বা ম্যানুয়াল ঠিকানা ব্যবহার করতে পারবেন।'
            : 'Map tiles could not load cleanly (offline or restricted network), but pin clicks and manual entry still work.'}
        </p>
      )}
    </div>
  )
}

export function ShopLocationPicker({
  lang,
  district,
  zoneId,
  area,
  streetAddress,
  coords,
  onDistrictChange,
  onZoneChange,
  onAreaChange,
  onStreetAddressChange,
  onCoordsChange,
}: ShopLocationPickerProps) {
  const [method, setMethod] = useState<LocationMethodMode>('manual')
  const [gpsState, setGpsState] = useState<GpsState>('idle')
  const [gpsMessage, setGpsMessage] = useState<string | null>(null)

  const selectedZone =
    DHAKA_PILOT_ZONES.find((z) => z.zone_id === zoneId) || DHAKA_PILOT_ZONES[0]

  const mapCenter =
    coords ||
    (district === 'Dhaka'
      ? DHAKA_ZONE_CENTROIDS[zoneId] || DISTRICT_CENTROIDS.Dhaka
      : DISTRICT_CENTROIDS[district] || DISTRICT_CENTROIDS.Dhaka)

  const applyInferredCoords = (lat: number, lng: number) => {
    onCoordsChange({ lat, lng })
    const inferred = inferLocationFromCoordinates(lat, lng)
    onDistrictChange(inferred.district)
    if (inferred.isDhakaMetro) {
      onZoneChange(inferred.zoneId)
      onAreaChange(inferred.area)
    } else {
      onAreaChange(inferred.area)
    }
  }

  const handleDetectGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsState('unavailable')
      setGpsMessage(
        lang === 'bn'
          ? 'এই ব্রাউজার বা ডিভাইসে GPS লোকেশন সুবিধা পাওয়া যায়নি। ম্যানুয়াল বা ম্যাপ ব্যবহার করুন।'
          : 'GPS geolocation is unavailable on this browser or device. Use Map or Manual entry instead.'
      )
      return
    }

    setGpsState('loading')
    setGpsMessage(null)

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(5))
        const lng = Number(position.coords.longitude.toFixed(5))
        applyInferredCoords(lat, lng)
        setGpsState('success')
        setGpsMessage(
          lang === 'bn'
            ? `অবস্থান শনাক্ত হয়েছে (${lat}, ${lng}) — কাছাকাছি জেলা ও জোন স্বয়ংক্রিয়ভাবে নির্বাচিত হয়েছে।`
            : `Location detected (${lat}, ${lng}) — nearest district and zone selected.`
        )
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsState('denied')
          setGpsMessage(
            lang === 'bn'
              ? 'লোকেশন অনুমতি প্রত্যাখ্যান করা হয়েছে। চিন্তা নেই — নিচের ম্যানুয়াল ঠিকানা বা ম্যাপ দিয়ে নিবন্ধন সম্পন্ন করতে পারবেন।'
              : 'Location permission was denied. You can still complete registration using Manual entry or the Map.'
          )
        } else {
          setGpsState('unavailable')
          setGpsMessage(
            lang === 'bn'
              ? 'GPS সিগন্যাল বা অবস্থান পাওয়া যায়নি। অনুগ্রহ করে ম্যাপ পিন বা ম্যানুয়াল ঠিকানা ব্যবহার করুন।'
              : 'GPS position could not be retrieved. Please select via Map or Manual entry.'
          )
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    )
  }

  return (
    <div className="rounded-hk-lg bg-hk-surface2/55 border border-hk-border p-3.5 sm:p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-xs font-bold text-hk-text">
          <MapPin className="w-4 h-4 text-hk-primary shrink-0" />
          <span>
            {lang === 'bn'
              ? 'দোকানের অবস্থান নির্বাচন (জিপিএস • ম্যাপ • ম্যানুয়াল)'
              : 'Shop Location (GPS • Map • Manual)'}
          </span>
        </div>
        <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-hk-surface border border-hk-border font-semibold text-hk-muted">
          Bangladesh
        </span>
      </div>

      {/* 3 Selection Mode Tabs */}
      <div
        role="tablist"
        aria-label={lang === 'bn' ? 'অবস্থান নির্বাচনের ধরন' : 'Location selection mode'}
        className="grid grid-cols-3 gap-1.5 p-1 rounded-full bg-hk-surface border border-hk-border"
      >
        {(
          [
            {
              key: 'manual' as const,
              icon: Navigation,
              label: lang === 'bn' ? 'ম্যানুয়াল' : 'Manual',
            },
            {
              key: 'gps' as const,
              icon: LocateFixed,
              label: lang === 'bn' ? 'জিপিএস' : 'GPS',
            },
            {
              key: 'map' as const,
              icon: MapPin,
              label: lang === 'bn' ? 'ম্যাপ পিন' : 'Map Pin',
            },
          ]
        ).map((tab) => {
          const Icon = tab.icon
          const active = method === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMethod(tab.key)}
              className={cn(
                'min-h-[42px] px-2.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all',
                active
                  ? 'bg-hk-primary text-hk-primaryText shadow-hk-sm'
                  : 'text-hk-muted hover:text-hk-text'
              )}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* GPS Mode */}
      {method === 'gps' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-hk-md bg-hk-surface border border-hk-border">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-hk-text">
                {coords
                  ? `${district}${district === 'Dhaka' ? ` • ${zoneId}` : ''} • ${area}`
                  : lang === 'bn'
                  ? 'বাটনে ক্লিক করে বর্তমান GPS অবস্থান নিন'
                  : 'Click to detect your current GPS position'}
              </p>
              <p className="text-[11px] font-latin text-hk-muted mt-0.5">
                {coords
                  ? `Lat: ${coords.lat.toFixed(5)} • Lng: ${coords.lng.toFixed(5)}`
                  : lang === 'bn'
                  ? 'অনুমতি না দিলে ম্যানুয়াল বা ম্যাপ দিয়েও এগোতে পারবেন'
                  : 'Optional — you can always proceed with Manual entry if denied'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleDetectGps}
              disabled={gpsState === 'loading'}
              className="min-h-[44px] px-4 py-2 rounded-full bg-hk-primary hover:bg-hk-primaryHover text-hk-primaryText text-xs font-bold inline-flex items-center gap-2 shadow-hk-sm disabled:opacity-60 transition-all shrink-0"
            >
              <LocateFixed className={cn('w-4 h-4', gpsState === 'loading' && 'animate-spin')} />
              <span>
                {gpsState === 'loading'
                  ? lang === 'bn'
                    ? 'অবস্থান খুঁজছে...'
                    : 'Detecting...'
                  : lang === 'bn'
                  ? 'জিপিএস অবস্থান নিন'
                  : 'Detect via GPS'}
              </span>
            </button>
          </div>

          {gpsMessage && (
            <div
              role="status"
              className={cn(
                'flex items-start gap-2 p-2.5 rounded-hk-sm border text-xs',
                gpsState === 'success'
                  ? 'bg-hk-success-soft border-hk-success/35 text-hk-success'
                  : 'bg-hk-warning-soft border-hk-warning/35 text-hk-text'
              )}
            >
              {gpsState === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-hk-warning" />
              )}
              <span>{gpsMessage}</span>
            </div>
          )}

          <LeafletInteractiveMap
            lat={mapCenter.lat}
            lng={mapCenter.lng}
            lang={lang}
            onSelect={applyInferredCoords}
          />
        </div>
      )}

      {/* Interactive Map Mode */}
      {method === 'map' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] text-hk-muted px-1">
            <span>
              {lang === 'bn'
                ? 'ম্যাপে ক্লিক করুন অথবা সোনালি পিন টেনে দোকানের অবস্থান ঠিক করুন।'
                : 'Click anywhere on the map or drag the gold pin to set your shop location.'}
            </span>
            {coords && (
              <span className="font-latin font-semibold text-hk-text shrink-0">
                {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
              </span>
            )}
          </div>
          <LeafletInteractiveMap
            lat={mapCenter.lat}
            lng={mapCenter.lng}
            lang={lang}
            onSelect={applyInferredCoords}
          />
        </div>
      )}

      {/* Structured District / Zone / Area + Manual Road/Market Address (always visible for accuracy) */}
      <div className="space-y-2.5 pt-1">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-hk-muted mb-1">
              {lang === 'bn' ? 'জেলা / শহর' : 'District / City'} <span className="text-hk-danger">*</span>
            </label>
            <select
              value={district}
              onChange={(e) => {
                const nextDistrict = e.target.value
                onDistrictChange(nextDistrict)
                if (nextDistrict === 'Dhaka') {
                  onAreaChange(selectedZone.included_areas[0])
                } else {
                  onAreaChange(nextDistrict)
                }
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-hk-sm border border-hk-border bg-hk-surface text-hk-text text-xs font-medium focus:ring-2 focus:ring-hk-primary focus:outline-none"
            >
              {BD_DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {district === 'Dhaka' ? (
            <div>
              <label className="block text-[11px] font-semibold text-hk-muted mb-1">
                {lang === 'bn' ? 'ঢাকা জোন (৮টি পাইলট জোন)' : 'Dhaka Pilot Zone (8 Zones)'}{' '}
                <span className="text-hk-danger">*</span>
              </label>
              <select
                value={zoneId}
                onChange={(e) => onZoneChange(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-hk-sm border border-hk-border bg-hk-surface text-hk-text text-xs font-medium focus:ring-2 focus:ring-hk-primary focus:outline-none"
              >
                {DHAKA_PILOT_ZONES.map((z) => (
                  <option key={z.zone_id} value={z.zone_id}>
                    {z.zone_id} — {lang === 'bn' ? z.zone_name_bn : z.zone_name} ({z.included_areas.join(', ')})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-semibold text-hk-muted mb-1">
                {lang === 'bn' ? 'এলাকা / উপজেলা / বাজার' : 'Area / Upazila / Market'}{' '}
                <span className="text-hk-danger">*</span>
              </label>
              <input
                type="text"
                value={area}
                onChange={(e) => onAreaChange(e.target.value)}
                required
                placeholder={lang === 'bn' ? 'উদাঃ সদর বাজার' : 'e.g. Sadar Bazar'}
                className="w-full min-h-[42px] px-3 py-2 rounded-hk-sm border border-hk-border bg-hk-surface text-hk-text text-xs font-medium focus:ring-2 focus:ring-hk-primary focus:outline-none"
              />
            </div>
          )}
        </div>

        {district === 'Dhaka' && (
          <div>
            <label className="block text-[11px] font-semibold text-hk-muted mb-1">
              {lang === 'bn'
                ? 'নির্দিষ্ট এলাকা / মহল্লা (জোন অনুযায়ী)'
                : 'Specific Area / Neighbourhood (Zone-Matched)'}{' '}
              <span className="text-hk-danger">*</span>
            </label>
            <select
              value={
                selectedZone.included_areas.includes(area)
                  ? area
                  : selectedZone.included_areas[0]
              }
              onChange={(e) => onAreaChange(e.target.value)}
              required
              className="w-full min-h-[42px] px-3 py-2 rounded-hk-sm border border-hk-border bg-hk-surface text-hk-text text-xs font-medium focus:ring-2 focus:ring-hk-primary focus:outline-none"
            >
              {selectedZone.included_areas.map((areaName) => (
                <option key={areaName} value={areaName}>
                  {areaName}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-semibold text-hk-muted mb-1">
            {lang === 'bn'
              ? 'সড়ক / বাজার / বাড়ি নম্বর (ম্যানুয়াল ঠিকানা — ঐচ্ছিক)'
              : 'Road / Market / House Address (Manual Entry — Optional)'}
          </label>
          <input
            type="text"
            value={streetAddress}
            onChange={(e) => onStreetAddressChange(e.target.value)}
            placeholder={
              lang === 'bn'
                ? 'উদাঃ রোড ৯/এ, সাতমসজিদ রোড, নিউ মার্কেট সংলগ্ন'
                : 'e.g. Road 9/A, Satmasjid Road, Near Super Market'
            }
            className="w-full min-h-[42px] px-3 py-2 rounded-hk-sm border border-hk-border bg-hk-surface text-hk-text placeholder:text-hk-muted/70 text-xs font-medium focus:ring-2 focus:ring-hk-primary focus:outline-none"
          />
        </div>

        <p className="flex items-start gap-1.5 text-[11px] text-hk-muted leading-relaxed">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-hk-primary" />
          <span>
            {lang === 'bn'
              ? 'নোট: GPS বা ম্যাপের অবস্থান জেলা/জোন/এলাকা ঠিক করতে সাহায্য করে। সার্ভারে জেলা, ঢাকা জোন, এলাকা এবং আপনার লেখা পূর্ণ ঠিকানা সংরক্ষিত হয়।'
              : 'Note: GPS/map coordinates auto-fill District, Zone & Area; the backend stores your District, Dhaka Zone, Area, and manual Street Address.'}
          </span>
        </p>
      </div>
    </div>
  )
}
