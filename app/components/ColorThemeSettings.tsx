import {Check,RotateCcw} from 'lucide-react';
import {colorThemes,defaultColorTheme} from '../../lib/color-theme.mjs';
import {tr as t} from '../../lib/language.mjs';

export function ColorThemeSettings({selected,onSelect}:{selected:string,onSelect:(id:string)=>void}){
 return <section className="color-theme-settings" aria-label={t('颜色主题')}>
  <div className="color-theme-heading">
   <h3>{t('颜色主题')}</h3>
   <button type="button" className="color-theme-reset" disabled={selected===defaultColorTheme} onClick={()=>onSelect(defaultColorTheme)}>
    <RotateCcw size={15}/>{t('还原默认配色')}
   </button>
  </div>
  <div className="color-theme-swatches">
   {colorThemes.map(({id,name})=><button type="button" key={id} className="color-theme-swatch" data-theme-sample={id}
    aria-pressed={selected===id} onClick={()=>onSelect(id)}>
    <span className="color-theme-art" aria-hidden="true">
     <span className="color-theme-mini-title"/>
     <span className="color-theme-mini-channel"/>
     <span className="color-theme-mini-stage"><i/><i/><b/></span>
     {selected===id&&<span className="color-theme-selected"><Check size={12}/></span>}
    </span>
    <span>{t(name)}</span>
   </button>)}
  </div>
 </section>;
}
