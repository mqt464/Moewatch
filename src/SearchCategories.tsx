const genres = ['', 'Action', 'Adventure', 'Drama', 'Fantasy', 'Romance', 'Slice of Life', 'Sci-Fi'];

export function SearchCategories({ genre, select }: { genre: string; select: (genre: string) => void }) {
  const categories = genre && !genres.includes(genre) ? [...genres, genre] : genres;
  return <div className="search-categories" role="group" aria-label="Anime categories">
    {categories.map(value => <button key={value} type="button" className="search-category" aria-pressed={genre === value} onClick={() => select(value)}>{value || 'All anime'}</button>)}
  </div>;
}
