import React, { useEffect, useMemo, useRef, useState } from 'react';
import type * as LeafletTypes from 'leaflet';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  ChevronUp,
  LocateFixed,
  MapPin,
  Navigation,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useTranslation } from '@/locales/i18n';
import { BANGLADESH_DISTRICTS, detectBranchLocation, reverseGeocodeMock } from '@/services/mockServices';
import { Button, Spinner } from '@/components/ui/UI';
import { MOTION_EASE, type Branch, type LocationMethod } from '@/lib/core';

interface LeafletMapBoxProps {
  lat: number;
  lng: number;
  onSelect: (lat: number, lng: number) => void;
}

const LeafletMapBox: React.FC<LeafletMapBoxProps> = ({ lat, lng, onSelect }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletTypes.Map | null>(null);
  const markerRef = useRef<LeafletTypes.CircleMarker | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;
    let disposed = false;

    void import('leaflet').then((mod) => {
      if (disposed || !containerRef.current) return;
      const L = mod.default;

      const map = L.map(containerRef.current, {
        center: [lat, lng],
        zoom: 14,
        zoomControl: true,
        attributionControl: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19,
      }).addTo(map);

      const marker = L.circleMarker([lat, lng], {
        radius: 10,
        color: '#382719',
        weight: 3,
        fillColor: '#D9AD35',
        fillOpacity: 1,
      }).addTo(map);

      const pinIcon = L.divIcon({
        className: 'hk-map-pin',
        html: `<div style="width:24px;height:24px;border-radius:9999px;background:#D9AD35;border:3px solid #382719;box-shadow:0 4px 12px rgba(0,0,0,0.3);cursor:grab;"></div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      const dragPin = L.marker([lat, lng], { icon: pinIcon, draggable: true }).addTo(map);
      dragPin.on('dragend', () => {
        const pos = dragPin.getLatLng();
        const nextLat = Number(pos.lat.toFixed(5));
        const nextLng = Number(pos.lng.toFixed(5));
        marker.setLatLng([nextLat, nextLng]);
        onSelect(nextLat, nextLng);
      });

      map.on('click', (e: LeafletTypes.LeafletMouseEvent) => {
        const nextLat = Number(e.latlng.lat.toFixed(5));
        const nextLng = Number(e.latlng.lng.toFixed(5));
        marker.setLatLng([nextLat, nextLng]);
        dragPin.setLatLng(e.latlng);
        onSelect(nextLat, nextLng);
      });

      mapRef.current = map;
      markerRef.current = marker;
      setTimeout(() => map.invalidateSize(), 200);
    });

    return () => {
      disposed = true;
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (map && marker) {
      marker.setLatLng([lat, lng]);
      map.panTo([lat, lng], { animate: true });
    }
  }, [lat, lng]);

  return (
    <div className="relative rounded-hk-md overflow-hidden border border-hk-border shadow-hk-sm">
      <div ref={containerRef} className="w-full h-56 z-0" />
    </div>
  );
};

interface BranchCardEditorProps {
  branch: Branch;
  index: number;
  expanded: boolean;
  onToggleExpand: () => void;
  onChange: (updated: Branch) => void;
  onRemove?: () => void;
}

const BranchCardEditor: React.FC<BranchCardEditorProps> = ({
  branch,
  index,
  expanded,
  onToggleExpand,
  onChange,
  onRemove,
}) => {
  const { t, language } = useTranslation();
  const [locating, setLocating] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [areaSearch, setAreaSearch] = useState('');

  const areasForDistrict = useMemo(() => {
    const found =
      BANGLADESH_DISTRICTS.find((d) => d.district === branch.district) ??
      BANGLADESH_DISTRICTS[0];
    if (!areaSearch.trim()) return found.areas;
    return found.areas.filter((a) =>
      a.name.toLowerCase().includes(areaSearch.toLowerCase())
    );
  }, [branch.district, areaSearch]);

  const handleMethodSwitch = (method: LocationMethod) => {
    onChange({ ...branch, locationMethod: method });
    setGpsNotice(null);
  };

  const handleDetectGps = async () => {
    setLocating(true);
    setGpsNotice(null);
    try {
      const res = await detectBranchLocation();
      onChange({
        ...branch,
        lat: res.lat,
        lng: res.lng,
        district: res.district,
        area: res.area,
        roadOrMarket: res.roadOrMarket,
        address: res.address,
        locationMethod: 'gps',
      });
      setGpsNotice(t.location.gpsSimulatedNote);
    } catch {
      setGpsNotice(t.location.gpsDenied);
    } finally {
      setLocating(false);
    }
  };

  const handleMapSelect = async (lat: number, lng: number) => {
    onChange({ ...branch, lat, lng, locationMethod: 'map' });
    const geo = await reverseGeocodeMock(lat, lng);
    onChange({
      ...branch,
      lat,
      lng,
      district: geo.district,
      area: geo.area,
      address: branch.roadOrMarket
        ? `${branch.roadOrMarket}, ${geo.area}, ${geo.district}`
        : geo.address,
      locationMethod: 'map',
    });
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={MOTION_EASE.springGentle}
      className="rounded-hk-lg border border-hk-border bg-hk-surface shadow-hk-sm overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 bg-hk-surface2/55">
        <button
          type="button"
          onClick={onToggleExpand}
          className="flex items-center gap-2.5 text-left flex-1 min-w-0"
        >
          <span className="w-8 h-8 rounded-full bg-hk-primary/20 text-hk-text font-bold text-xs inline-flex items-center justify-center shrink-0 font-latin">
            {index + 1}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-sm text-hk-text truncate">
                {branch.name || t.location.defaultBranchName}
              </span>
              {branch.isDefault && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-hk-primary/20 text-hk-text">
                  {t.location.defaultBadge}
                </span>
              )}
            </div>
            <p className="text-xs text-hk-muted truncate">
              {branch.area}, {branch.district} •{' '}
              <span className="font-latin">
                {branch.lat.toFixed(4)}, {branch.lng.toFixed(4)}
              </span>
            </p>
          </div>
        </button>
        <div className="flex items-center gap-1 shrink-0">
          {!branch.isDefault && onRemove && (
            <button
              type="button"
              onClick={onRemove}
              aria-label={t.location.removeBranch}
              className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-full text-hk-danger hover:bg-hk-danger-soft transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleExpand}
            aria-expanded={expanded}
            aria-label={expanded ? 'Collapse branch' : 'Expand branch'}
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-full text-hk-muted hover:text-hk-text hover:bg-hk-surface2"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="overflow-hidden"
          >
            <div className="p-4 space-y-4 border-t border-hk-border/60">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-hk-text mb-1">
                    {t.location.branchNameLabel}
                  </label>
                  <input
                    type="text"
                    value={branch.name}
                    onChange={(e) => onChange({ ...branch, name: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-hk-text mb-1">
                    {t.auth.phoneLabel}
                  </label>
                  <input
                    type="tel"
                    value={branch.phone ?? ''}
                    placeholder="017XXXXXXXX"
                    onChange={(e) => onChange({ ...branch, phone: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text font-latin"
                  />
                </div>
              </div>

              {/* 3 Location Selection Modes */}
              <div
                role="tablist"
                aria-label="Location method"
                className="grid grid-cols-3 gap-1.5 p-1 rounded-full bg-hk-surface2 border border-hk-border"
              >
                {(
                  [
                    { key: 'gps', label: t.location.methodGps, icon: LocateFixed },
                    { key: 'manual', label: t.location.methodManual, icon: Navigation },
                    { key: 'map', label: t.location.methodMap, icon: MapPin },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = branch.locationMethod === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleMethodSwitch(item.key)}
                      className={`min-h-[40px] px-2.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all ${
                        active
                          ? 'bg-hk-primary text-hk-primaryText shadow-hk-sm'
                          : 'text-hk-muted hover:text-hk-text'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {branch.locationMethod === 'gps' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-hk-md bg-hk-surface2/55 border border-hk-border">
                    <div className="text-xs text-hk-muted">
                      <p className="font-semibold text-hk-text">{branch.address}</p>
                      <p className="font-latin mt-0.5">
                        Lat: {branch.lat.toFixed(5)} • Lng: {branch.lng.toFixed(5)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={handleDetectGps}
                      loading={locating}
                      icon={locating ? <Spinner size={14} /> : <LocateFixed className="w-4 h-4" />}
                    >
                      {locating ? t.location.gpsLocating : t.location.gpsLocateBtn}
                    </Button>
                  </div>
                  {gpsNotice && (
                    <p className="text-xs px-3 py-2 rounded-hk-sm bg-hk-warning-soft text-hk-text border border-hk-warning/30">
                      {gpsNotice}
                    </p>
                  )}
                  <LeafletMapBox lat={branch.lat} lng={branch.lng} onSelect={handleMapSelect} />
                </div>
              )}

              {branch.locationMethod === 'manual' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-hk-text mb-1">
                        {t.location.districtLabel}
                      </label>
                      <select
                        value={branch.district}
                        onChange={(e) => {
                          const dist = BANGLADESH_DISTRICTS.find(
                            (d) => d.district === e.target.value
                          );
                          const firstArea = dist?.areas[0];
                          onChange({
                            ...branch,
                            district: e.target.value,
                            area: firstArea?.name ?? '',
                            lat: firstArea?.lat ?? branch.lat,
                            lng: firstArea?.lng ?? branch.lng,
                          });
                        }}
                        className="w-full min-h-[44px] px-3 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text"
                      >
                        {BANGLADESH_DISTRICTS.map((d) => (
                          <option key={d.district} value={d.district}>
                            {d.district}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-hk-text mb-1">
                        {t.location.areaLabel}
                      </label>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-hk-muted absolute left-3 top-3 pointer-events-none" />
                        <input
                          type="text"
                          value={areaSearch}
                          onChange={(e) => setAreaSearch(e.target.value)}
                          placeholder={language === 'bn' ? 'এলাকা খুঁজুন...' : 'Filter area...'}
                          className="w-full min-h-[38px] pl-8 pr-3 mb-1.5 rounded-hk-sm bg-hk-surface border border-hk-border text-xs text-hk-text"
                        />
                      </div>
                      <select
                        value={branch.area}
                        onChange={(e) => {
                          const areaObj = areasForDistrict.find(
                            (a) => a.name === e.target.value
                          );
                          onChange({
                            ...branch,
                            area: e.target.value,
                            lat: areaObj?.lat ?? branch.lat,
                            lng: areaObj?.lng ?? branch.lng,
                            address: `${branch.roadOrMarket ? `${branch.roadOrMarket}, ` : ''}${e.target.value}, ${branch.district}`,
                          });
                        }}
                        className="w-full min-h-[44px] px-3 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text"
                      >
                        {areasForDistrict.map((a) => (
                          <option key={a.name} value={a.name}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-hk-text mb-1">
                        {t.location.roadLabel}
                      </label>
                      <input
                        type="text"
                        value={branch.roadOrMarket}
                        onChange={(e) =>
                          onChange({ ...branch, roadOrMarket: e.target.value })
                        }
                        className="w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-hk-text mb-1">
                        {t.location.addressLabel}
                      </label>
                      <input
                        type="text"
                        value={branch.address}
                        onChange={(e) => onChange({ ...branch, address: e.target.value })}
                        className="w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text"
                      />
                    </div>
                  </div>
                </div>
              )}

              {branch.locationMethod === 'map' && (
                <div className="space-y-2.5">
                  <p className="text-xs text-hk-muted">{t.location.mapHint}</p>
                  <LeafletMapBox lat={branch.lat} lng={branch.lng} onSelect={handleMapSelect} />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-hk-muted pt-1">
                    <span>{branch.address}</span>
                    <span className="font-latin font-medium">
                      {branch.lat.toFixed(5)}, {branch.lng.toFixed(5)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

interface BranchLocationPickerProps {
  branches: Branch[];
  onChange: (branches: Branch[]) => void;
}

export const BranchLocationPicker: React.FC<BranchLocationPickerProps> = ({
  branches,
  onChange,
}) => {
  const { t } = useTranslation();
  const [expandedId, setExpandedId] = useState<string>(branches[0]?.id ?? '');

  const handleAddBranch = () => {
    const num = branches.length + 1;
    const newBranch: Branch = {
      id: `branch-${Date.now()}-${num}`,
      name: `শাখা ${num}`,
      isDefault: false,
      district: 'Dhaka',
      area: 'Dhanmondi 27',
      roadOrMarket: '',
      address: 'ধানমন্ডি ২৭, ঢাকা',
      lat: 23.7511,
      lng: 90.3772,
      locationMethod: 'map',
      phone: '',
    };
    onChange([...branches, newBranch]);
    setExpandedId(newBranch.id);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-hk-text">{t.location.sectionTitle}</h3>
      </div>

      <div className="space-y-2.5">
        <AnimatePresence initial={false}>
          {branches.map((branch, idx) => (
            <BranchCardEditor
              key={branch.id}
              branch={branch}
              index={idx}
              expanded={expandedId === branch.id}
              onToggleExpand={() =>
                setExpandedId((prev) => (prev === branch.id ? '' : branch.id))
              }
              onChange={(updated) =>
                onChange(branches.map((b) => (b.id === updated.id ? updated : b)))
              }
              onRemove={
                branch.isDefault
                  ? undefined
                  : () => onChange(branches.filter((b) => b.id !== branch.id))
              }
            />
          ))}
        </AnimatePresence>
      </div>

      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={handleAddBranch}
        icon={<Plus className="w-4 h-4" />}
        className="w-full sm:w-auto"
      >
        {t.location.addAnotherBranch.replace('+ ', '')}
      </Button>
    </div>
  );
};
