import {
  BookOpen, Layers, Network, Cpu, Radio, Wifi, Signal, Antenna, Satellite, Zap, BatteryCharging, CircuitBoard,
  Calculator, Sigma, Atom, FlaskConical, Shield, Lock, Globe, Map, Landmark, Scale, Users, Brain, Clock, Calendar,
  Lightbulb, Target, Database, Server, Code, Gauge, Cable, TriangleAlert, Star, Puzzle, ListChecks, Flame, Briefcase,
} from 'lucide-react';

// Short names the AI may use for section icons (see ICONS in prompts.js) and
// the content-type icons from constants.js → lucide components.
const MAP = {
  book: BookOpen, layers: Layers, network: Network, cpu: Cpu, radio: Radio, wifi: Wifi, signal: Signal,
  antenna: Antenna, satellite: Satellite, zap: Zap, battery: BatteryCharging, circuit: CircuitBoard,
  calculator: Calculator, sigma: Sigma, atom: Atom, flask: FlaskConical, shield: Shield, lock: Lock, globe: Globe,
  map: Map, landmark: Landmark, scale: Scale, users: Users, brain: Brain, clock: Clock, calendar: Calendar,
  lightbulb: Lightbulb, target: Target, database: Database, server: Server, code: Code, gauge: Gauge, cable: Cable,
  alert: TriangleAlert, star: Star, puzzle: Puzzle,
  BookOpen, Zap, ListChecks, Landmark, Flame, Calculator, Briefcase, Sigma,
};

export default function Icon({ name, ...props }) {
  const C = MAP[name] || BookOpen;
  return <C {...props} />;
}
