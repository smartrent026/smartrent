import {
  Car,
  Sofa,
  Zap,
  Flame,
  Wind,
  Shield,
  ArrowUpDown,
  Sun,
  Trees
} from 'lucide-react';

export const AMENITY_OPTIONS = [
  { value: 'Parking', label: 'Parking', icon: Car },
  { value: 'Furnished', label: 'Furnished', icon: Sofa },
  { value: 'UPS/Generator', label: 'UPS/Generator', icon: Zap },
  { value: 'Gas', label: 'Gas', icon: Flame },
  { value: 'AC', label: 'AC', icon: Wind },
  { value: 'Security', label: 'Security', icon: Shield },
  { value: 'Lift', label: 'Lift', icon: ArrowUpDown },
  { value: 'Balcony', label: 'Balcony', icon: Sun },
  { value: 'Garden', label: 'Garden', icon: Trees }
];

export const AMENITY_MAP = Object.fromEntries(
  AMENITY_OPTIONS.map((item) => [item.value, item])
);
