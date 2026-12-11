'use client';
import type {ComponentProps} from 'react';

type Props=Omit<ComponentProps<'svg'>,'children'>&{size?:number|string};

export function LoadingRing({size=16,className,...props}:Props){
 const labelled=props.role||props['aria-label']||props['aria-labelledby'];
 return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round"
  focusable="false" aria-hidden={!labelled} className={className?`loading-ring ${className}`:'loading-ring'} {...props}>
  <circle className="loading-ring__track" cx="12" cy="12" r="8.75"/>
  <circle className="loading-ring__trail" cx="12" cy="12" r="8.75" pathLength="360" strokeDasharray="104 256"/>
  <circle cx="12" cy="12" r="8.75" pathLength="360" strokeDasharray="68 292" strokeDashoffset="-36"/>
 </svg>;
}
