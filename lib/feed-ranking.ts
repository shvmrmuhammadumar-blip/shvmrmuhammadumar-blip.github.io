export type FeedRankablePost = {
  id: string;
  user_id: string;
  created_at: string;
  likes?: readonly unknown[] | null;
  comments?: readonly { count?: number | null }[] | null;
};

type RankedPost<T> = {
  post: T;
  score: number;
  publishedAt: number;
};

function publishedAtOf(post: FeedRankablePost): number {
  const timestamp = Date.parse(post.created_at);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function engagementOf(post: FeedRankablePost): number {
  const likes = post.likes?.length ?? 0;
  const comments = Math.max(0, post.comments?.[0]?.count ?? 0);
  return Math.max(0, likes) + comments * 1.5;
}

/**
 * Ranks the current candidate page using only data already returned by POST_SELECT.
 * It deliberately does not infer interests from private watch history or analytics.
 */
export function rankFeedPosts<T extends FeedRankablePost>(
  posts: readonly T[],
  followedIds: readonly string[],
  now = Date.now(),
): T[] {
  if (posts.length < 2) return [...posts];

  const followed = new Set(followedIds);
  const maxEngagement = Math.max(0, ...posts.map(engagementOf));
  const engagementCeiling = Math.log1p(maxEngagement);

  const ranked: RankedPost<T>[] = posts.map((post) => {
    const publishedAt = publishedAtOf(post);
    const ageHours = Math.max(0, (now - publishedAt) / 3_600_000);
    const freshness = Math.pow(0.5, ageHours / 72);
    const engagement = engagementCeiling > 0
      ? Math.log1p(engagementOf(post)) / engagementCeiling
      : 0;
    const creatorAffinity = followed.has(post.user_id) ? 1 : 0;

    return {
      post,
      publishedAt,
      score: freshness * 0.58 + engagement * 0.30 + creatorAffinity * 0.12,
    };
  });

  ranked.sort((a, b) => {
    const scoreDifference = b.score - a.score;
    if (Math.abs(scoreDifference) > 1e-9) return scoreDifference;
    if (a.publishedAt !== b.publishedAt) return b.publishedAt - a.publishedAt;
    return a.post.id < b.post.id ? -1 : a.post.id > b.post.id ? 1 : 0;
  });

  // Avoid letting one creator occupy the whole visible run when alternatives exist.
  const result: T[] = [];
  while (ranked.length) {
    const recentAuthors = result.slice(-4).map((post) => post.user_id);
    const eligibleIndex = ranked.findIndex(({ post }) =>
      recentAuthors.filter((authorId) => authorId === post.user_id).length < 2,
    );
    const nextIndex = eligibleIndex >= 0 ? eligibleIndex : 0;
    result.push(ranked.splice(nextIndex, 1)[0].post);
  }

  return result;
}
