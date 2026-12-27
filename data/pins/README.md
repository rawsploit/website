PIN codes and post-office positions, one file per 1-degree tile (lat_lng.json):
  p: { pin: [[lat, lng], ...] }  post offices of that PIN in the tile
  i: { pin: "District, State" }
Source: India Post, All India Pincode Directory (data.gov.in), via github.com/dropdevrahul/pincodes-india.
Licence: Government Open Data Licence - India. Cleaned: rows without a position or outside India dropped,
and offices more than 40 km from their PIN's median position dropped as mistakes.
