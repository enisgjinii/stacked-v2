/*
  # Charm Configurator Database Schema

  1. New Tables
    - `charms`
      - `id` (uuid, primary key) - Unique identifier for each charm
      - `shopify_product_id` (text) - Shopify product ID for cart integration
      - `name` (text) - Charm name/title
      - `description` (text) - Charm description
      - `price` (decimal) - Charm price
      - `model_url` (text) - URL to 3D model file (GLB/GLTF)
      - `thumbnail_url` (text) - URL to thumbnail image
      - `category` (text) - Charm category for filtering
      - `in_stock` (boolean) - Availability status
      - `created_at` (timestamptz) - Creation timestamp
      - `updated_at` (timestamptz) - Last update timestamp

    - `saved_configurations`
      - `id` (uuid, primary key) - Unique configuration ID
      - `user_id` (uuid, nullable) - User ID for authenticated users
      - `configuration_data` (jsonb) - JSON data storing charm positions and IDs
      - `band_color` (text) - Selected band color
      - `created_at` (timestamptz) - Creation timestamp
      - `updated_at` (timestamptz) - Last update timestamp

  2. Security
    - Enable RLS on both tables
    - Public read access for charms
    - Authenticated users can create/read/update their own configurations
*/

-- Create charms table
CREATE TABLE IF NOT EXISTS charms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shopify_product_id text NOT NULL,
  name text NOT NULL,
  description text DEFAULT '',
  price decimal(10, 2) NOT NULL DEFAULT 0.00,
  model_url text NOT NULL,
  thumbnail_url text NOT NULL,
  category text DEFAULT 'general',
  in_stock boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Create saved_configurations table
CREATE TABLE IF NOT EXISTS saved_configurations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  configuration_data jsonb NOT NULL,
  band_color text DEFAULT 'black',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Enable RLS
ALTER TABLE charms ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_configurations ENABLE ROW LEVEL SECURITY;

-- RLS Policies for charms (public read access)
CREATE POLICY "Anyone can view charms"
  ON charms
  FOR SELECT
  TO public
  USING (true);

CREATE POLICY "Only authenticated users can insert charms"
  ON charms
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Only authenticated users can update charms"
  ON charms
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- RLS Policies for saved_configurations
CREATE POLICY "Users can view their own configurations"
  ON saved_configurations
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own configurations"
  ON saved_configurations
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own configurations"
  ON saved_configurations
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own configurations"
  ON saved_configurations
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_charms_category ON charms(category);
CREATE INDEX IF NOT EXISTS idx_charms_in_stock ON charms(in_stock);
CREATE INDEX IF NOT EXISTS idx_saved_configurations_user_id ON saved_configurations(user_id);

-- Insert sample charms for demonstration
INSERT INTO charms (shopify_product_id, name, description, price, model_url, thumbnail_url, category, in_stock)
VALUES
  ('charm-001', 'Heart Charm', 'Classic heart-shaped charm', 15.99, '/models/charms/heart.glb', 'https://images.pexels.com/photos/1191531/pexels-photo-1191531.jpeg?auto=compress&cs=tinysrgb&w=400', 'classic', true),
  ('charm-002', 'Star Charm', 'Shiny star charm', 12.99, '/models/charms/star.glb', 'https://images.pexels.com/photos/1114690/pexels-photo-1114690.jpeg?auto=compress&cs=tinysrgb&w=400', 'classic', true),
  ('charm-003', 'Moon Charm', 'Crescent moon charm', 14.99, '/models/charms/moon.glb', 'https://images.pexels.com/photos/1114690/pexels-photo-1114690.jpeg?auto=compress&cs=tinysrgb&w=400', 'celestial', true),
  ('charm-004', 'Lightning Bolt', 'Electric lightning bolt charm', 16.99, '/models/charms/bolt.glb', 'https://images.pexels.com/photos/1591447/pexels-photo-1591447.jpeg?auto=compress&cs=tinysrgb&w=400', 'power', true),
  ('charm-005', 'Flower Charm', 'Delicate flower charm', 13.99, '/models/charms/flower.glb', 'https://images.pexels.com/photos/1457842/pexels-photo-1457842.jpeg?auto=compress&cs=tinysrgb&w=400', 'nature', true),
  ('charm-006', 'Crown Charm', 'Royal crown charm', 18.99, '/models/charms/crown.glb', 'https://images.pexels.com/photos/1457847/pexels-photo-1457847.jpeg?auto=compress&cs=tinysrgb&w=400', 'luxury', true)
ON CONFLICT DO NOTHING;
