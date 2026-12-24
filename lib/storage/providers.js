
const s3Fields = (region, endpoint) => [
    { name: "bucket", label: "Bucket Name", required: true, placeholder: "my-bucket" },
    { name: "bucketUrl", label: "Public / CDN URL", url: true, placeholder: "Optional" },
    { name: "accessKey", label: "Access Key", secret: true, required: true },
    { name: "secretKey", label: "Secret Key", secret: true, required: true },
    { name: "region", label: "Region", required: true, placeholder: region },
    { name: "endpoint", label: "Endpoint", required: true, url: true, placeholder: endpoint },
];

export const STORAGE_PROVIDERS = {
    digitalocean: {
        label: "DigitalOcean Spaces",
        adapter: "s3",
        fields: s3Fields("blr1", "https://blr1.digitaloceanspaces.com"),
    },
    aws: {
        label: "Amazon S3",
        adapter: "s3",
        fields: s3Fields("ap-south-1", "https://s3.ap-south-1.amazonaws.com"),
    },
};

export const DEFAULT_PROVIDER = "digitalocean";

// accessKey -> storage_digitalocean_access_key (matches your existing rows)
export const settingKey = (provider, field) =>
    `storage_${provider}_${field.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`;

export const hasFlag = (field) => `has${field[0].toUpperCase()}${field.slice(1)}`;