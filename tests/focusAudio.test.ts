import { describe, expect, it } from 'vitest';
import { buildYouTubeEmbedUrl, extractYouTubeVideoId } from '../src/lib/focusAudio';

describe('focusAudio (YouTube URL parsing for Pomodoro Focus Mode)', () => {
  it('extracts 11-char YouTube video IDs from watch, share, live, shorts, and embed links', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=jfKfPfyJRdk')).toBe('jfKfPfyJRdk');
    expect(extractYouTubeVideoId('https://youtu.be/jfKfPfyJRdk?si=abc')).toBe('jfKfPfyJRdk');
    expect(extractYouTubeVideoId('https://www.youtube.com/live/jfKfPfyJRdk')).toBe('jfKfPfyJRdk');
    expect(extractYouTubeVideoId('https://m.youtube.com/shorts/jfKfPfyJRdk')).toBe('jfKfPfyJRdk');
    expect(extractYouTubeVideoId('https://invalid.example.com/abc')).toBeNull();
  });

  it('builds privacy-enhanced youtube-nocookie embed URL with loop playlist', () => {
    const url = buildYouTubeEmbedUrl('jfKfPfyJRdk', true);
    expect(url).toContain('youtube-nocookie.com/embed/jfKfPfyJRdk');
    expect(url).toContain('loop=1');
    expect(url).toContain('playlist=jfKfPfyJRdk');
  });
});
