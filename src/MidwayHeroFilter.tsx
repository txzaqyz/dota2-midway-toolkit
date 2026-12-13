import { useId } from 'react'
import type { MidwayHero } from './catalog'

export function MidwayHeroFilter<Hero extends Pick<MidwayHero, 'id' | 'label'>>({ heroes, selected, change, showAll }: {
  showAll?: boolean
  heroes: Hero[]
  selected?: Hero
  change: (hero?: Hero) => void
}) {
  const title = useId()
  return (
    <section className="catalog-heroes" aria-labelledby={title}>
      <div className="catalog-heroes-heading">
        <h3 id={title}>迷乱奇境英雄{selected && ` · ${selected.label}`}</h3>
        {selected && !showAll && <button type="button" onClick={() => change()}>清除英雄</button>}
      </div>
      <div className="hero-picker" role="group" aria-label={showAll ? '英雄物品池' : '英雄装备池'}>
        {showAll && <button className="all-heroes" type="button" aria-pressed={!selected} onClick={() => change()}>全部英雄</button>}
        {heroes.map((hero) => <button key={hero.id} type="button" aria-pressed={hero.id === selected?.id}
          onClick={() => change(hero)}>
          <img src={`${import.meta.env.BASE_URL}heroes/${hero.id}.png`} alt="" loading="lazy" />
          <span>{hero.label}</span>
        </button>)}
      </div>
    </section>
  )
}
