export interface Settings {
  pattern: URLPattern;
  tagLink: (url: string, tag: string, previous?: string, head?: string) => string;
  head: string;
}

export default function getSettingsForURL(url: string): Settings | undefined {
  return settings.find((settings) => settings.pattern.test(url));
}

export const settings: Settings[] = [
  {
    pattern: new URLPattern("https://github.com/*"),
    head: "HEAD",
    tagLink(url, tag, previous) {
      if (!previous) {
        return `${url}/releases/tag/${tag}`;
      }

      return `${url}/compare/${previous}...${tag}`;
    },
  },
  {
    pattern: new URLPattern("https://bitbucket.org/*"),
    head: "master", // or main?
    tagLink(url, tag, previous) {
      if (!previous) {
        return `${url}/src/${tag}`;
      }

      return `${url}/branches/compare/${tag}%0D${previous}`;
    },
  },
  {
    pattern: new URLPattern("https://gitlab.*/*"),
    head: "master",
    tagLink(url, tag, previous) {
      if (!previous) {
        return `${url}/-/tags/${tag}`;
      }

      return `${url}/-/compare/${previous}...${tag}`;
    },
  },
  {
    pattern: new URLPattern("https://codeberg.org/*"),
    head: "HEAD",
    tagLink(url, tag, previous) {
      if (!previous) {
        return `${url}/src/tag/${tag}`;
      }

      return `${url}/compare/${previous}...${tag}`;
    },
  },
  {
    pattern: new URLPattern("https://dev.azure.com/*"),
    head: "master",
    tagLink(url, tag, previous, head) {
      if (!previous) {
        return `${url}?version=GT${tag}`;
      }

      let tagPrefix = "GT";

      if (tag === head) {
        tagPrefix = "GB";
      }

      return `${url}/branchCompare?baseVersion=GT${previous}&targetVersion=${tagPrefix}${tag}`;
    },
  },
];
