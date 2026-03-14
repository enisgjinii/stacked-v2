export interface Database {
  public: {
    Tables: {
      charms: {
        Row: {
          id: string;
          shopify_product_id: string;
          shopify_variant_id?: string | null;
          name: string;
          description: string;
          price: number;
          model_url: string;
          thumbnail_url: string;
          category: string;
          in_stock: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          shopify_product_id: string;
          shopify_variant_id?: string | null;
          name: string;
          description?: string;
          price?: number;
          model_url: string;
          thumbnail_url: string;
          category?: string;
          in_stock?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          shopify_product_id?: string;
          shopify_variant_id?: string | null;
          name?: string;
          description?: string;
          price?: number;
          model_url?: string;
          thumbnail_url?: string;
          category?: string;
          in_stock?: boolean;
          created_at?: string;
          updated_at?: string;
        };
      };
      saved_configurations: {
        Row: {
          id: string;
          user_id: string | null;
          configuration_data: ConfigurationData;
          band_color: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          configuration_data: ConfigurationData;
          band_color?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          configuration_data?: ConfigurationData;
          band_color?: string;
          created_at?: string;
          updated_at?: string;
        };
      };
    };
  };
}

export interface ConfigurationData {
  slots: Array<{
    position: number;
    charmId: string | null;
  }>;
}

type CharmRow = Database['public']['Tables']['charms']['Row'];
type CharmInsertRow = Database['public']['Tables']['charms']['Insert'];

export interface Charm extends CharmRow {
  currency_code?: string | null;
}

export interface CharmInsert extends CharmInsertRow {
  currency_code?: string | null;
}

export type SavedConfiguration = Database['public']['Tables']['saved_configurations']['Row'];

export interface SlotCharm {
  position: number;
  charm: Charm | null;
}

export interface CartItem {
  charm: Charm;
  quantity: number;
}
