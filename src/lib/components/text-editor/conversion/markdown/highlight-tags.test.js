import { describe, expect, it } from 'vitest';

import { findHighlightedLines } from './highlight-tags.js';

describe('findHighlightedLines', () => {
  it.each([
    [
      ['{% highlight js %}', 'a', '', '{% endhighlight %}', 'b'],
      [1, 2],
    ],
    [['{%- highlight js -%}', 'a'], []],
    [['{% highlight js %} a', 'b', '{% endhighlight %}'], []],
    [['a', '{% endhighlight %}'], []],
  ])('finds the lines of code in %j', (lines, result) => {
    expect([...findHighlightedLines(lines)]).toEqual(result);
  });
});
