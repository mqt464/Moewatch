import { AnimeMenu } from './AnimeMenu';
import { TextMotion } from './TextMotion';
import { RatingBadge, PopularityBadge, EpisodesBadge, YearBadge } from './HeroMetadata';
import { AnimeTitle } from './AnimeTitle';
import { useMemo, useState } from 'react';
import { Link } from './navigation';
import { type Anime } from './catalog';
import type { Progress } from './library';
import { usePreferences } from './PreferencesContext';
import { episodeThumbnailUrl, resumeFrame } from './episodeThumbnail';

export function ContinueCard({ anime, progress: saved }: { anime: Anime; progress?: Progress }) {
  const progress = saved || { anime, episode: 1, time: 0, duration: anime.duration * 60, updated: 0 };
  const { preferences } = usePreferences();
  const details = progress.anime;
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const [loadedSource, setLoadedSource] = useState('');
  const frame = useMemo(() => resumeFrame(details.id, progress.episode, progress.time), [details.id, progress.episode, progress.time, progress.updated]);
  const percent = Math.min(100, Math.max(0, Math.round(progress.time / (progress.duration || 1) * 100)));
  const minutes = Math.max(1, Math.ceil((progress.duration - progress.time) / 60));
  const candidates = [frame, details.episodeArtwork?.find(item => item.number === progress.episode)?.thumbnail, episodeThumbnailUrl(details.id, progress.episode, preferences), details.banner, details.cover];
  const imageSource = candidates.find(source => source && !failedSources.includes(source)) || '';
  return <AnimeMenu anime={anime}><article className="continue-item">
    <Link className="continue-card" to={'/watch/' + details.id + '/' + progress.episode} state={{ autoplay: true, episodeThumbnail: imageSource }}>
      <div className="continue-art"><img src={imageSource} alt="" width={640} height={360} loading="lazy" decoding="async" style={{ opacity: loadedSource === imageSource ? 1 : 0 }} onLoad={event => { const image = event.currentTarget; image.decode().catch(() => {}).then(() => setLoadedSource(imageSource)); }} onError={() => setFailedSources(previous => [...previous, imageSource])} />
        <div className="poster-metadata"><div className="poster-top-shade" aria-hidden="true" /><div className="poster-metadata-reveal">
          {preferences.cardDetails.includes('rating') && <RatingBadge anime={details} />}
          {preferences.cardDetails.includes('popularity') && <PopularityBadge anime={details} />}
          {preferences.cardDetails.includes('episodes') && <EpisodesBadge anime={details} />}
          {preferences.cardDetails.includes('year') && <YearBadge anime={details} />}
          {preferences.cardDetails.includes('format') && <span className="metadata-chip metadata-format">{details.format}</span>}
        </div></div>
        <div className="poster-playback">
          <div className="continue-playback-meta">
            <span className="poster-episode"><TextMotion kind="number">{`Episode ${progress.episode}`}</TextMotion></span>
            {progress.time > 0 && progress.time < progress.duration && <span className="continue-remaining"><TextMotion kind="number">{`${minutes} ${minutes === 1 ? 'minute' : 'minutes'} left`}</TextMotion></span>}
          </div>
          <span className="progress-track" role="progressbar" aria-label={details.title + ' episode progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ transform: `scaleX(${percent / 100})` }} /></span>
        </div>
      </div>
      <h3 title={details.title === details.romaji ? details.title : `${details.title} / ${details.romaji}`}><AnimeTitle anime={details} /></h3>
    </Link>
  </article></AnimeMenu>;
}
