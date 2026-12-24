// Keeping the view separate lets the existing server-rendered verification
// exercise the component without loading stylesheet imports in Node.
import './capability-gap-compact.css';
export { CapabilityBanner } from './CapabilityGapBannerView';
